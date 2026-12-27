#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Build a self-contained, offline console, including corresponding source."""

import gzip
import hashlib
import json
import shutil
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
UPSTREAM = ROOT.parent / "www/apps"
APPS = (
    "terminal",
    "editor",
    "gpio",
    "pwm",
    "calculator",
    "resistor-calculator",
    "settings",
    "oled",
    "relay",
    "webcam",
)


def pack(path, files):
    with (
        path.open("wb") as out,
        gzip.GzipFile(filename="", mode="wb", fileobj=out, mtime=0) as gz,
    ):
        with tarfile.open(fileobj=gz, mode="w") as archive:
            for label, src in sorted(files.items()):
                info = tarfile.TarInfo("Onion-Console/" + label)
                info.size = src.stat().st_size
                info.mode = 0o755 if src.name == "omega-web" else 0o644
                with src.open("rb") as f:
                    archive.addfile(info, f)


def build():
    out = ROOT / "dist"
    if out.is_symlink():
        raise ValueError("Unexpected output directory")
    if out.exists():
        shutil.rmtree(out)
    public = out / "public"
    public.mkdir(parents=True)
    sources = {"LICENSE": ROOT.parent / "LICENSE"}
    files = [
        "server.py",
        "workspace.py",
        "device.py",
        "omega-web",
        "build.py",
        "package.json",
        "package-lock.json",
        "README.md",
        "omegapi.pam",
    ]
    for name in files:
        src = ROOT / name
        sources["omegapi/" + name] = src
        if name in (
            "server.py",
            "device.py",
            "workspace.py",
            "omega-web",
            "omegapi.pam",
        ):
            shutil.copyfile(src, out / name)
    for src in sorted((ROOT / "tests").glob("*.py")):
        sources["omegapi/tests/" + src.name] = src
    version = json.loads((ROOT / "package.json").read_text())["version"]
    (out / "VERSION").write_text(version + "\n")
    for name in (
        "index.html",
        "console.js",
        "console.css",
        "mark.svg",
        "locale.js",
        "peripherals.js",
        "editor.js",
        "docks.js",
        "docks.css",
    ):
        src = ROOT / "ui" / name
        sources["omegapi/ui/" + name] = src
        shutil.copyfile(src, public / name)
    for src in sorted((ROOT / "ui/assets").iterdir()):
        if src.is_file() and src.suffix in (".webp", ".txt", ".woff2"):
            sources["omegapi/ui/assets/" + src.name] = src
            shutil.copyfile(src, public / src.name)
    catalog = []
    for kind in APPS:
        folder = UPSTREAM / ("onion-" + kind)
        app = json.loads((folder / "app.json").read_text())
        if app["id"] != folder.name or not app["icon"]:
            raise ValueError(kind)
        for item in ("app.json", "icon.png"):
            sources[f"www/apps/{folder.name}/{item}"] = folder / item
        catalog.append(dict(id=kind, name=app["name"]))
    (public / "apps.json").write_text(json.dumps(catalog))
    # The editor and individual language modes load on demand.
    cm = ROOT / "node_modules/codemirror"
    shutil.copyfile(cm / "LICENSE", public / "codemirror-LICENSE.txt")
    shutil.copyfile(cm / "lib/codemirror.css", public / "codemirror.css")
    modes = (
        "clike python javascript ruby perl php lua go rust haskell swift sql css xml "
        "htmlmixed markdown shell yaml toml properties nginx dockerfile cmake diff "
        "powershell r tcl julia protobuf gas erlang groovy clojure d dart verilog "
        "vhdl pascal fortran octave"
    ).split()
    core = [cm / "lib/codemirror.js", cm / "addon/mode/simple.js", cm / "mode/meta.js"]
    (public / "codemirror.js").write_bytes(b"\n;\n".join(f.read_bytes() for f in core))
    for mode in modes:
        shutil.copyfile(
            cm / "mode" / mode / (mode + ".js"), public / ("mode-" + mode + ".js")
        )
    (public / "modes.json").write_text(json.dumps(modes))
    dep = ROOT / "node_modules/@xterm"
    for name in ("xterm", "addon-fit"):
        folder = dep / name
        shutil.copyfile(folder / "lib" / (name + ".js"), public / (name + ".js"))
        shutil.copyfile(folder / "LICENSE", public / (name + "-LICENSE.txt"))
    # Keep a visible keyboard focus ring when the terminal receives focus.
    style = (
        (dep / "xterm/css/xterm.css")
        .read_text()
        .replace("outline: none;", "outline: 2px solid #49c9ab;")
    )
    (public / "xterm.css").write_text(style)
    shutil.copyfile(ROOT.parent / "LICENSE", public / "LICENSE.txt")
    module=ROOT/"omega_docks.py"
    if module.is_file():
        sources["omegapi/omega_docks.py"]=module
    pack(public / "source.tar.gz", sources)
    # Precompress static text on the build host. The board never runs gzip.
    for p in sorted(public.iterdir()):
        if p.suffix in (".js", ".css", ".json", ".svg", ".html"):
            with p.with_name(p.name + ".gz").open("wb") as dest:
                with gzip.GzipFile(filename="", mode="wb", fileobj=dest, mtime=0) as gz:
                    gz.write(p.read_bytes())
    manifest = {
        p.name: hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(public.iterdir())
    }
    (out / "assets.json").write_text(json.dumps(manifest, sort_keys=True) + "\n")
    print(
        "OmegaPI Console",
        version,
        len(manifest),
        "files",
        sum(p.stat().st_size for p in public.iterdir()),
        "bytes",
    )


if __name__ == "__main__":
    build()
