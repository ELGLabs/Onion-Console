# SPDX-License-Identifier: AGPL-3.0-only
"""Read board state and call only the documented OmegaPI command line tools."""

import asyncio
import json
import os
import platform
import re
import shutil
import subprocess
import time
from pathlib import Path

OMEGA = "/usr/local/sbin/omega"
RUN = Path("/run/omegapi")
PINS = (0, 1, 2, 3, 14, 35, 36, 37)
PWM = {0: 18, 2: 20, 3: 21}
MUX = {"uart2": ("uart", "gpio", "pwm23"), "pwm0": ("pwm", "gpio")}
MOUNTS = Path("/proc/mounts")


def read(path, fallback=""):
    try:
        return Path(path).read_text().strip()
    except OSError:
        return fallback


def system():
    total, _, free = shutil.disk_usage("/")
    memory = {
        m[1]: int(m[2]) * 1024
        for m in re.finditer(
            r"^(MemTotal|MemAvailable):\s+(\d+)", read("/proc/meminfo"), re.MULTILINE
        )
    }
    root = next(
        (
            line.split()[:3]
            for line in read(MOUNTS).splitlines()
            if line.split()[1:2] == ["/"]
        ),
        [],
    )
    return dict(
        hostname=platform.node(),
        kernel=platform.release(),
        arch=platform.machine(),
        debian=read("/etc/debian_version"),
        uptime=int(float(read("/proc/uptime", "0").split()[0])),
        memory=memory,
        load=os.getloadavg()[0],
        total=total,
        free=free,
        persistent="Debian ext4 persistent root" in read("/run/omega-origin"),
        root=root,
        ssid=read(RUN / "ap-ssid"),
        ssh=(RUN / "sshd.pid").exists(),
        zone=read("/etc/timezone"),
        version=read(Path(__file__).parent / "VERSION"),
        devices={
            k: Path(p).exists()
            for k, p in {
                "Arduino Dock UART": "/dev/ttyS1",
                "UART2": "/dev/ttyS2",
                "I²C": "/dev/i2c-0",
                "SPI CS1": "/dev/spidev0.1",
                "GPIO": "/dev/gpiochip0",
                "Wi-Fi": "/sys/class/net/wlan0",
                "Ethernet": "/sys/class/net/lan0",
                "SD card": "/dev/mmcblk0p1",
            }.items()
        },
    )


async def execute(*args, req=None, timeout=25):
    proc = await asyncio.create_subprocess_exec(
        OMEGA,
        *args,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(
            proc.communicate(json.dumps(req).encode() if req is not None else b""),
            timeout,
        )
    except (TimeoutError, asyncio.CancelledError):
        if proc.returncode is None:
            proc.kill()
        await proc.wait()
        raise ValueError(
            "Board operation timed out. Check the serial console."
        ) from None
    if proc.returncode:
        messages = [
            line[7:180]
            for line in err.decode(errors="replace").splitlines()
            if line.startswith("omega: ")
        ]
        raise ValueError(
            messages[-1]
            if messages
            else (
                "Wi-Fi operation failed. Check the radio status."
                if args[0] == "wifi"
                else "Board operation failed. Check the device and pin mode."
            )
        )
    return out.decode(errors="replace").strip()


def number(value, options):
    if type(value) != int or value not in options:
        raise ValueError("Invalid pin, channel or value")
    return str(value)


def hardware_command(form):
    kind = form.get("kind")
    mode = form.get("mode")
    if kind == "gpio" and mode in ("get", "input", "direction", "release", "set"):
        pin = number(form.get("pin"), PINS)
        return ["gpio", mode, pin] + (
            [number(form.get("value"), (0, 1))] if mode == "set" else []
        )
    if kind == "led" and mode in ("on", "off", "heartbeat", "timer"):
        return ["led", mode]
    if (
        kind == "mux"
        and mode in MUX
        and form.get("function") in MUX[mode]
        and form.get("confirm") is True
    ):
        return ["mux", "set", mode, form["function"]]
    if kind == "pwm" and mode in ("set", "off"):
        ch = number(form.get("channel"), PWM)
        duty = (
            []
            if mode == "off"
            else [
                number(form.get("hz"), range(10, 1000001)),
                number(form.get("percent"), range(101)),
            ]
        )
        return ["pwm", mode, *duty, "--channel", ch]
    if (
        kind == "arduino"
        and mode in ("signature", "reset")
        and form.get("confirm") is True
    ):
        return ["arduino", mode]
    raise ValueError("Unsupported hardware command")


def hardware():
    return dict(
        pins=list(PINS),
        mux={
            group: read("/sys/bus/platform/devices/omega-mux-" + group + "/mode")
            for group in MUX
        },
        led=read("/sys/class/leds/amber:system/brightness"),
        dock=Path("/dev/ttyS1").exists(),
        modes={
            str(pin): read(f"/sys/class/gpio/gpio{pin}/direction", "unclaimed")
            for pin in PINS
        },
    )


async def network(form):
    action = form.get("action")
    if action == "reload":
        # Leave this request's connection alive until its reply is delivered.
        profiles = await network({"action": "list", "role": "ap"})
        if not profiles["persistent"] or not profiles["results"]:
            raise ValueError("Save an access point on a Persistent card first.")
        with open("/run/omega-wifi-reload.log", "wb") as log:
            subprocess.Popen(
                ["/bin/sh", "-c", "sleep 2 && exec /usr/local/sbin/omega wifi reload"],
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=log,
                start_new_session=True,
            )
        return {"ok": True}
    role = form.get("role", "station")
    if role not in ("station", "ap") or action not in (
        "list",
        "overview",
        "status",
        "scan",
        "priority",
        "remove",
        "edit",
        "set",
    ):
        raise ValueError("Unknown Wi-Fi operation")
    if role == "ap" and action not in ("list", "edit", "set"):
        raise ValueError("Use a serial console to disable the AP.")
    allowed = ("role", "action", "ssid", "password", "channel", "move")
    if any(not isinstance(form.get(k, ""), str) for k in ("ssid", "password", "move")):
        raise ValueError("Expected text for Wi-Fi settings")
    req = {k: form[k] for k in allowed if k in form}
    return json.loads(await execute("wifi", "manage", req=req, timeout=38))


class NetworkRequests:
    """Serialize access to the radio and share overlapping dashboard reads."""

    def __init__(self):
        self.lock = asyncio.Lock()
        self.pending = {}
        self.scan = None
        self.expires = 0

    async def perform(self, form):
        action = form.get("action")
        role = form.get("role", "station")
        if action in ("overview", "scan", "status", "list") and role in (
            "station",
            "ap",
        ):
            key = (action, role)
            if key not in self.pending:
                self.pending[key] = asyncio.create_task(self.read(key))
            return await asyncio.shield(self.pending[key])
        if self.lock.locked() or self.pending:
            raise ValueError("Wi-Fi is busy. Wait for the current operation to finish.")
        async with self.lock:
            self.scan = None
            return await network(form)

    async def read(self, key):
        try:
            action, role = key
            async with self.lock:
                scan = key == ("scan", "station")
                if scan and self.scan is not None and time.monotonic() < self.expires:
                    return self.scan
                result = await network({"action": action, "role": role})
                if scan:
                    # A phone can reconnect and repeat a request after the reply
                    # was lost. Avoid taking the radio off channel again.
                    self.scan = result
                    self.expires = time.monotonic() + 5
                return result
        finally:
            self.pending.pop(key, None)
