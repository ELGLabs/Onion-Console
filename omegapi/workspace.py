# SPDX-License-Identifier: AGPL-3.0-only
"""Workspace for the editor. All names are relative to an open directory."""

import contextlib
import hashlib
import os
import secrets
import stat
from pathlib import Path

ROOT = Path("/root/OmegaPI")
MAX_FILE = 1024 * 1024
MAX_TEXT = 256 * 1024
DIR_FLAGS = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
READ_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK


def parts(path):
    if not isinstance(path, str) or len(path) > 600:
        raise ValueError("Invalid path")
    result = path.split("/") if path else []
    if len(result) > 16:
        raise ValueError("Too many subfolders")
    for name in result:
        if (
            not name
            or name.startswith(".")
            or not name.isprintable()
            or "\\" in name
            or len(name.encode()) > 180
        ):
            raise ValueError("Use a regular name without leading dots or slashes")
    return result


@contextlib.contextmanager
def folder(names):
    ROOT.mkdir(mode=0o700, exist_ok=True)
    fd = os.open(ROOT, DIR_FLAGS)
    try:
        device = os.fstat(fd).st_dev
        for name in names:
            child = os.open(name, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
            if os.fstat(fd).st_dev != device:
                raise ValueError("Mount point outside workspace")
        yield fd
    finally:
        os.close(fd)


def check(info):
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError("Only regular, unlinked files are supported")


def entry(path):
    names = parts(path)
    if not names:
        raise ValueError("Choose a file or subfolder")
    return names[:-1], names[-1]


def listing(path):
    items = []
    with folder(parts(path)) as fd:
        with os.scandir(fd) as scan:
            for item in scan:
                try:
                    parts(item.name)
                    info = item.stat(follow_symlinks=False)
                    directory = stat.S_ISDIR(info.st_mode)
                    if not directory:
                        check(info)
                except (ValueError, OSError):
                    continue
                if len(items) >= 512:
                    raise ValueError(
                        "Use the terminal for folders with more than 512 entries"
                    )
                items.append(
                    {
                        "name": item.name,
                        "directory": directory,
                        "size": info.st_size,
                        "modified": int(info.st_mtime),
                    }
                )
    return {
        "path": path,
        "files": sorted(
            items, key=lambda i: (not i["directory"], i["name"].casefold())
        ),
    }


def read_file(fd, name, limit):
    with os.fdopen(os.open(name, READ_FLAGS, dir_fd=fd), "rb") as f:
        info = os.fstat(f.fileno())
        check(info)
        data = f.read(limit + 1)
        if len(data) > limit:
            raise ValueError("This file is too large. Transfer it using SFTP.")
        return data, info


def get(path, text=False):
    names, name = entry(path)
    with folder(names) as fd:
        data, _ = read_file(fd, name, MAX_TEXT if text else MAX_FILE)
    if not text:
        return data
    if b"\0" in data:
        raise ValueError("Download binary files instead")
    try:
        return {"text": data.decode(), "revision": hashlib.sha256(data).hexdigest()}
    except UnicodeDecodeError:
        raise ValueError("The editor requires UTF-8 text") from None


def put(path, data, revision=None):
    names, name = entry(path)
    if not isinstance(data, bytes) or len(data) > (
        MAX_FILE if revision is None else MAX_TEXT
    ):
        raise ValueError("File size exceeds the editor or upload limit")
    with folder(names) as fd:
        mode = 0o600
        if revision is not None:
            previous, info = read_file(fd, name, MAX_TEXT)
            if hashlib.sha256(previous).hexdigest() != revision:
                raise ValueError("File changed. Reopen it before saving.")
            mode = stat.S_IMODE(info.st_mode) & 0o700
        v = os.fstatvfs(fd)
        if v.f_bavail * v.f_frsize < len(data) + (4 << 20):
            raise ValueError("Insufficient free storage")
        temp = ".write-" + secrets.token_hex(10)
        file = os.open(
            temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode, dir_fd=fd
        )
        try:
            with os.fdopen(file, "wb") as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            if revision is None:
                os.link(temp, name, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
            else:
                os.replace(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
            os.fsync(fd)
        finally:
            try:
                os.unlink(temp, dir_fd=fd)
            except FileNotFoundError:
                pass
    return {"revision": hashlib.sha256(data).hexdigest()}


def change(path, action, newname=None):
    names, name = entry(path)
    with folder(names) as fd:
        if action == "mkdir":
            os.mkdir(name, 0o700, dir_fd=fd)
        else:
            info = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if action == "rename":
                check(info)
                if len(parts(newname)) != 1:
                    raise ValueError("Choose a file name")
                os.link(
                    name, newname, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False
                )
                os.unlink(name, dir_fd=fd)
            elif action == "delete":
                if stat.S_ISDIR(info.st_mode):
                    os.rmdir(name, dir_fd=fd)
                else:
                    check(info)
                    os.unlink(name, dir_fd=fd)
            else:
                raise ValueError("Unknown operation")
        os.fsync(fd)
    return {"ok": True}
