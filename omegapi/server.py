#!/usr/bin/python3
# SPDX-License-Identifier: AGPL-3.0-only
"""OmegaPI console for an isolated Omega access point, Debian Bookworm."""

import asyncio
import base64
import collections
import contextlib
import ipaddress
import json
import logging
import mimetypes
import os
import secrets
import signal
import socket
import ssl
import time
from pathlib import Path
from urllib.parse import quote

import device
import tornado.httpserver
import tornado.ioloop
import tornado.websocket as ws
import workspace
from ptyprocess import PtyProcess
from tornado import web

BASE = Path(__file__).resolve().parent
STATE = Path("/etc/omegapi-web")
RUNTIME = Path("/run/omegapi-web")


def ap_address():
    try:
        value = (device.RUN / "ap-address").read_text().strip()
    except FileNotFoundError:
        return "192.168.3.1"
    address = ipaddress.IPv4Address(value)
    if (
        address not in ipaddress.IPv4Network("192.168.0.0/16")
        or address.packed[-1] != 1
    ):
        raise ValueError("Invalid access point address")
    return str(address)


HOST = ap_address()
ORIGIN = "https://" + HOST
COOKIE = "__Host-omega"
IDLE = 900
MAX_AGE = 3600
MAX_BODY = 1536 * 1024
CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    f"img-src 'self' data: blob:; font-src 'self'; connect-src 'self' wss://{HOST}; "
    "form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"
)


def authenticated(password):
    import pam

    if (
        not (isinstance(password, str) and 0 < len(password) <= 512)
        or "\x00" in password
    ):
        return False
    if password == "onioneer" or Path("/etc/omegapi-first-login").exists():
        return False
    return pam.pam().authenticate("root", password, service="omegapi", resetcreds=False)


def passwd_changed():
    return os.stat("/etc/shadow").st_mtime_ns


class Sessions:
    def __init__(self):
        self.users = {}
        self.failed = collections.deque(maxlen=24)
        self.busy = False

    def add(self, ip):
        self.collect()
        if len(self.users) >= 4:
            self.remove(next(iter(self.users)))
        sid = secrets.token_urlsafe(32)
        now = time.monotonic()
        self.users[sid] = dict(
            ip=ip, start=now, last=now, stamp=passwd_changed(), term=None
        )
        return sid

    def collect(self):
        now = time.monotonic()
        for sid, user in list(self.users.items()):
            if (
                now - user["last"] > IDLE
                or now - user["start"] > MAX_AGE
                or user["stamp"] != passwd_changed()
            ):
                self.remove(sid)

    def remove(self, sid):
        user = self.users.pop(sid, None)
        if user and user["term"] is not None:
            user["term"].close(4001, "Signed out")

    def lookup(self, handler, refresh=True):
        self.collect()
        sid = handler.get_cookie(COOKIE)
        user = self.users.get(sid)
        if user and user["ip"] == handler.request.remote_ip:
            if refresh:
                user["last"] = time.monotonic()
            return user
        return None

    async def login(self, password, ip):
        now = time.monotonic()
        while self.failed and now - self.failed[0][0] > 60:
            self.failed.popleft()
        if (
            self.busy
            or len(self.failed) >= 20
            or sum(i == ip for _, i in self.failed) >= 5
        ):
            raise web.HTTPError(429, reason="Wait a minute before signing in again.")
        self.busy = True
        try:
            ok = await asyncio.to_thread(authenticated, password)
        finally:
            self.busy = False
        if not ok:
            self.failed.append((now, ip))
            raise web.HTTPError(
                401,
                reason="Sign in with the current root password. Change the initial password over SSH or UART first.",
            )
        return self.add(ip)


def host_ok(handler):
    return (
        handler.request.host in (HOST, HOST + ":443")
        and handler.request.protocol == "https"
    )


class Handler(web.RequestHandler):
    def set_default_headers(self):
        self.set_header("Content-Security-Policy", CSP)
        self.set_header("X-Content-Type-Options", "nosniff")
        self.set_header("X-Frame-Options", "DENY")
        self.set_header("Cache-Control", "no-store")
        self.set_header("Referrer-Policy", "no-referrer")
        self.set_header("Cross-Origin-Resource-Policy", "same-origin")

    def prepare(self):
        if not host_ok(self):
            raise web.HTTPError(403)
        if self.request.method == "POST":
            if (
                self.request.headers.get("Origin") != ORIGIN
                or self.request.headers.get("X-Omega") != "console"
                or self.request.headers.get("Content-Type", "").split(";")[0]
                != "application/json"
            ):
                raise web.HTTPError(403)

    def write_error(self, status_code, **kwargs):
        self.finish(
            {
                "error": self._reason
                if status_code < 500
                else "Operation failed. Check the board log."
            }
        )

    def on_finish(self):
        # A bounded diagnostic with no payloads, user names or file paths.
        if self.request.path.startswith("/api/"):
            action = self.request.path.rsplit("/", 1)[-1]
            if action not in (
                "session",
                "login",
                "logout",
                "control",
                "hardware",
                "status",
                "wifi",
                "ports",
                "expansion",
                "temperature",
                "serial",
                "settings",
                "desktop",
                "camera",
                "files",
                "read",
                "save",
                "upload",
                "download",
                "delete",
                "rename",
                "mkdir",
            ):
                action = "unknown"
            elapsed = round(self.request.request_time() * 1000)
            if self.get_status() >= 400 or elapsed >= 1000:
                logging.warning(
                    "Console %s HTTP %s in %s ms", action, self.get_status(), elapsed
                )

    def log_exception(self, typ, exc, tb):
        if not isinstance(exc, web.HTTPError) or exc.status_code >= 500:
            logging.error("Web operation failed (%s)", typ.__name__)


class Static(Handler):
    def get(self, name=""):
        if self.request.path in ("/", "/OnionOS"):
            self.redirect("/OnionOS/")
            return
        name = (name or "index.html").lstrip("/")
        if name not in self.settings["assets"]:
            raise web.HTTPError(404)
        path = BASE / "public" / name
        self.set_header(
            "Content-Type", mimetypes.guess_type(name)[0] or "application/octet-stream"
        )
        gzipped = name + ".gz" in self.settings["assets"]
        if gzipped:
            self.set_header("Vary", "Accept-Encoding")
            if "gzip" in {
                enc.strip()
                for enc in self.request.headers.get("Accept-Encoding", "").split(",")
            }:
                path = path.with_name(name + ".gz")
                self.set_header("Content-Encoding", "gzip")
        if name.endswith((".js", ".png", ".svg", ".css", ".webp", ".woff2")):
            self.set_header("Cache-Control", "private, no-cache")
            self.set_header("Etag", '"' + self.settings["assets"][path.name] + '"')
            if self.check_etag_header():
                self.set_status(304)
                return
        if name == "source.tar.gz":
            self.set_header(
                "Content-Disposition",
                'attachment; filename="OmegaPI-console-source.tar.gz"',
            )
            self.set_header("Content-Type", "application/gzip")
        self.write(path.read_bytes())


class Redirect(web.RequestHandler):
    def get(self):
        self.redirect(ORIGIN + "/OnionOS/", permanent=False)

    def head(self):
        self.get()


class API(Handler):
    async def post(self, action):
        sessions = self.settings["sessions"]
        try:
            data = json.loads(self.request.body)
            if not isinstance(data, dict):
                raise ValueError("Expected an object")
        except (ValueError, RecursionError):
            raise web.HTTPError(400, reason="Invalid JSON") from None
        if action == "login":
            if data.get("user") != "root":
                raise web.HTTPError(401)
            if len(self.request.body) > 4096:
                raise web.HTTPError(400)
            sid = await sessions.login(data.get("password"), self.request.remote_ip)
            sessions.remove(self.get_cookie(COOKIE))
            self.set_cookie(
                COOKIE, sid, secure=True, httponly=True, samesite="Strict", path="/"
            )
            return self.finish({"ok": True})
        if action == "logout":
            sessions.remove(self.get_cookie(COOKIE))
            self.set_cookie(
                COOKIE,
                "",
                path="/",
                secure=True,
                httponly=True,
                samesite="Strict",
                max_age=0,
                expires=1,
            )
            return self.finish({"ok": True})
        if not sessions.lookup(self, refresh=action != "session"):
            raise web.HTTPError(401, reason="Sign in to continue.")
        try:
            result = await self.perform(action, data)
        except FileExistsError:
            raise web.HTTPError(
                409, reason="A file with this name already exists."
            ) from None
        except FileNotFoundError:
            raise web.HTTPError(404, reason="File or device unavailable.") from None
        except OSError:
            raise web.HTTPError(
                400,
                reason="Cannot open this item. Check permissions or whether the folder is empty.",
            ) from None
        except (UnicodeError, TypeError, KeyError, OverflowError):
            raise web.HTTPError(400, reason="Invalid field value.") from None
        except ValueError as exc:
            raise web.HTTPError(400, reason=str(exc)[:160]) from None
        if result is not None:
            self.finish(result)

    async def perform(self, action, data):
        if action == "session":
            return {"ok": True}
        if action == "status":
            return {**device.system(), "desktop": device.desktop({"mode": "list"})}
        if action == "desktop":
            return device.desktop(data)
        if action == "hardware":
            return device.hardware()
        if action == "ports":
            return device.ports()
        if action == "expansion":
            return await device.expansion(data)
        if action == "temperature":
            return await asyncio.to_thread(device.temperature, data.get("sensor"))
        if action == "serial":
            return await device.serial_read(data)
        if action == "settings":
            return await device.settings(data)
        if action == "camera":
            if data.get("confirm") is not True:
                raise ValueError("Confirm camera capture.")
            if self.settings["camera"].locked():
                raise web.HTTPError(409, reason="Camera is busy.")
            destination = device.camera_destination(data)
            async with self.settings["camera"]:
                image = await device.camera(data.get("resolution"))
                if destination:
                    await asyncio.to_thread(workspace.put, destination, image)
            self.set_header("Content-Type", "image/jpeg")
            self.finish(image)
            return None
        if action == "control":
            cmd = device.hardware_command(data)
            return {"output": await device.execute(*cmd), "hardware": device.hardware()}
        if action == "wifi":
            return await self.settings["wifi"].perform(data)
        path = data.get("path", "")
        if action == "files":
            return workspace.listing(path)
        if action == "read":
            return workspace.get(path, text=True)
        if action == "download":
            result = workspace.get(path)
            self.set_header("Content-Type", "application/octet-stream")
            self.set_header(
                "Content-Disposition",
                "attachment; filename*=UTF-8''" + quote(path.split("/")[-1]),
            )
            self.finish(result)
            return None
        if action == "upload":
            return workspace.put(path, base64.b64decode(data["base64"], validate=True))
        if action == "save":
            content = data.get("text")
            if (
                not isinstance(content, str)
                or "\x00" in content
                or len(content.encode()) > workspace.MAX_TEXT
            ):
                raise ValueError("Expected up to 256 KiB of text.")
            return workspace.put(path, content.encode(), data.get("revision"))
        if action in ("mkdir", "delete", "rename"):
            return workspace.change(path, action, data.get("name"))
        raise web.HTTPError(404)


class Terminal(ws.WebSocketHandler):
    """The interactive terminal always goes through Debian's login program."""

    process = None
    user = None
    fd = None
    pending = False
    writing = b""

    def check_origin(self, origin):
        return origin == ORIGIN

    def prepare(self):
        if not host_ok(self) or self.request.headers.get("Origin") != ORIGIN:
            raise web.HTTPError(403)
        self.user = self.settings["sessions"].lookup(self)
        if not self.user:
            raise web.HTTPError(401)
        if self.user["term"] is not None:
            raise web.HTTPError(409)

    def open(self):
        if (
            self.user["term"] is not None
            or self.settings["sessions"].lookup(self) is not self.user
        ):
            self.close(4001, "Terminal unavailable")
            return
        self.user["term"] = self
        self.set_nodelay(True)
        self.loop = asyncio.get_running_loop()
        try:
            self.process = PtyProcess.spawn(
                ["/bin/login"],
                cwd="/",
                env={
                    "TERM": "xterm-256color",
                    "LANG": "C.UTF-8",
                    "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                },
            )
            self.fd = self.process.fd
            os.set_blocking(self.fd, False)
            self.loop.add_reader(self.fd, self.receive_output)
        except Exception:
            self.close(4010, "Cannot start login")

    def receive_output(self):
        if self.fd is None:
            return
        try:
            chunk = os.read(self.fd, 8192)
            if chunk:
                self.loop.remove_reader(self.fd)
                future = self.write_message(chunk, binary=True)
                future.add_done_callback(self.drained)
                return
        except BlockingIOError:
            return
        except (OSError, ws.WebSocketClosedError):
            pass
        self.close(1000, "Login finished")

    def drained(self, future):
        if future.cancelled() or future.exception():
            self.close()
        elif self.fd is not None:
            self.loop.add_reader(self.fd, self.receive_output)

    def write_pending(self):
        if self.fd is None:
            return
        try:
            self.writing = self.writing[os.write(self.fd, self.writing) :]
            if not self.writing:
                self.loop.remove_writer(self.fd)
                return
        except BlockingIOError:
            pass
        except OSError:
            self.close()
            return
        self.loop.add_writer(self.fd, self.write_pending)

    def on_message(self, message):
        if not self.settings["sessions"].lookup(self) or self.fd is None:
            self.close(4001, "Signed out")
            return
        if isinstance(message, bytes):
            self.writing += message
            if len(self.writing) > 65536:
                self.close(1009, "Too much input")
            else:
                self.write_pending()
            return
        try:
            rows, cols = json.loads(message)
            if (
                type(rows) != int
                or type(cols) != int
                or not (2 <= rows <= 200 and 10 <= cols <= 400)
            ):
                raise ValueError()
            self.process.setwinsize(rows, cols)
        except (ValueError, TypeError, OSError, RecursionError):
            self.close(1008, "Invalid size")

    def on_close(self):
        if self.user and self.user["term"] is self:
            self.user["term"] = None
        if self.fd is not None:
            self.loop.remove_reader(self.fd)
            self.loop.remove_writer(self.fd)
            self.fd = None
        if self.process is not None:
            with contextlib.suppress(OSError, RuntimeError):
                self.process.close(force=True)
            self.process = None


def application():
    return web.Application(
        [
            (r"/", Static),
            (r"/OnionOS/?", Static),
            (r"/OnionOS/([a-zA-Z0-9._-]+)", Static),
            (r"/api/([a-z]+)", API),
            (r"/terminal", Terminal),
        ],
        sessions=Sessions(),
        wifi=device.NetworkRequests(),
        camera=asyncio.Lock(),
        assets=json.loads((BASE / "assets.json").read_text()),
        websocket_max_message_size=16384,
        websocket_ping_interval=30,
        websocket_ping_timeout=30,
        log_function=lambda request: None,
        compress_response=False,
        debug=False,
    )


def ap_socket(port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, b"ap0\0")
    s.bind((HOST, port))
    s.listen(12)
    s.setblocking(False)
    return s


async def serve():
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(STATE / "cert.pem", STATE / "key.pem")
    app = application()
    sessions = app.settings["sessions"]
    redirect = web.Application([(r"/.*", Redirect)], log_function=lambda request: None)
    https = tornado.httpserver.HTTPServer(
        app,
        ssl_options=ctx,
        xheaders=False,
        max_body_size=MAX_BODY,
        max_header_size=8192,
        body_timeout=18,
        idle_connection_timeout=100,
    )
    http = tornado.httpserver.HTTPServer(
        redirect,
        xheaders=False,
        max_body_size=2048,
        max_header_size=4096,
        body_timeout=5,
        idle_connection_timeout=10,
    )
    https.add_socket(ap_socket(443))
    http.add_socket(ap_socket(80))
    loop = asyncio.get_running_loop()
    event = asyncio.Event()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, event.set)
    timer = tornado.ioloop.PeriodicCallback(sessions.collect, 15000)
    timer.start()
    ready = RUNTIME / "ready"
    ready.write_text(str(os.getpid()) + "\n")
    print("OmegaPI Console ready on ap0", flush=True)
    try:
        await event.wait()
    finally:
        ready.unlink(missing_ok=True)
        timer.stop()
        https.stop()
        http.stop()
        for sid in list(sessions.users):
            sessions.remove(sid)
        await asyncio.sleep(0.12)


if __name__ == "__main__":
    os.umask(0o077)
    asyncio.run(serve())
