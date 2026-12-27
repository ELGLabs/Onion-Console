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

try:
    import omega_docks
except ModuleNotFoundError as error:
    if error.name != "omega_docks":
        raise
    omega_docks = None  # Standalone builds retain the original limited controls.

OMEGA = "/usr/local/sbin/omega"
RUN = Path("/run/omegapi")
PINS = (0, 1, 2, 3, 14, 35, 36, 37)
W1_CONTROL = "/sys/kernel/omegapi_w1/gpio"
SHARED = {18: "pwm0", 20: "uart2", 21: "uart2"}
PWM = {0: 18, 2: 20, 3: 21}
MUX = {"uart2": ("uart", "gpio", "pwm23"), "pwm0": ("pwm", "gpio")}
MOUNTS = Path("/proc/mounts")
USB_STATE = Path("/run/omega-usb")


def read(path, fallback=""):
    try:
        return Path(path).read_text().strip()
    except OSError:
        return fallback


def local_storage(mounts):
    """Show only managed mount points, without probing an attached disk."""
    volumes = []
    for line in mounts.splitlines():
        fields = line.split()
        if len(fields) < 4 or not re.fullmatch(
            r"/dev/sd[a-z]{1,2}[1-9][0-9]{0,2}", fields[0]
        ):
            continue
        name = fields[0][5:]
        if fields[1] != "/mnt/" + name or fields[2] not in ("ext4", "vfat", "exfat"):
            continue
        if not (USB_STATE / name).is_file():
            continue
        volumes.append(
            dict(path=fields[1], kind=fields[2], readonly="ro" in fields[3].split(","))
        )
    return volumes


def ethernet_status():
    modes = ("host", "client", "bridge", "router")
    try:
        active = json.loads(read(RUN / "ethernet.json", "{}")).get("mode")
    except (AttributeError, ValueError):
        active = None
    saved = read("/etc/omegapi/ethernet-mode")
    return dict(
        mode=active if active in modes else "off",
        saved=saved if saved in modes else "off",
        carrier=read("/sys/class/net/lan0/carrier") == "1",
    )


def system():
    board = dock_state()
    requirements = {
        "UART1": ("uart1", "uart"),
        "UART2": ("uart2", "uart"),
        "I²C": ("i2c", "i2c"),
        "SPI CS1": ("spi_cs1", "spi_cs1"),
    }

    def enabled(key):
        if board is None or key not in requirements:
            return True
        name, mode = requirements[key]
        return board["mux"][name] == mode

    total, _, free = shutil.disk_usage("/")
    memory = {
        m[1]: int(m[2]) * 1024
        for m in re.finditer(
            r"^(MemTotal|MemAvailable):\s+(\d+)", read("/proc/meminfo"), re.MULTILINE
        )
    }
    mounts = read(MOUNTS)
    root = next(
        (
            line.split()[:3]
            for line in mounts.splitlines()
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
        dockProfile=board["names"].get(board["id"]) if board else None,
        networkPending=(RUN / "wifi-pending").is_file(),
        stationFailed=(RUN / "station-failed").is_file(),
        root=root,
        usb=local_storage(mounts),
        ethernet=ethernet_status(),
        ssid=read(RUN / "ap-ssid"),
        ssh=(RUN / "sshd.pid").exists(),
        zone=read("/etc/timezone"),
        version=read(Path(__file__).parent / "VERSION"),
        devices={
            k: Path(p).exists() and enabled(k)
            for k, p in {
                "UART1": "/dev/ttyS1",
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


async def execute(*args, req=None, timeout=25, binary=OMEGA):
    proc = await asyncio.create_subprocess_exec(
        binary,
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


def dock_state():
    if omega_docks is None:
        return None
    return omega_docks.snapshot()


def hardware_command(form):
    board = dock_state()
    kind = form.get("kind")
    if board is None or kind == "led":
        return checked_action(form, board)
    if form.get("dock") != board["id"]:
        raise ValueError("Dock selection changed. Refresh and retry.")
    return ["--expect-dock", board["id"], *checked_action(form, board)]


def checked_action(form, board):
    if board:
        mux = board["options"]
        pwm = board["channels"]
        pins = [pin for pin in board["pins"] if str(pin) != read(W1_CONTROL)]
        outputs = [pin for pin in board["outputs"] if pin in pins]
        wire = board["w1pins"]
    else:
        mux, pwm, pins = MUX, PWM, available_pins(pin_modes())
        outputs = [pin for pin in PINS if pin in pins]
        wire = PINS
    kind = form.get("kind")
    mode = form.get("mode")
    if board and kind == "dock" and form.get("confirm") is True:
        if (
            mode == "set"
            and isinstance(form.get("name"), str)
            and form["name"] in board["names"]
        ):
            return ["dock", "set", form["name"], "--confirm"]
        if mode == "rgb" and board["id"] == "expansion":
            color = form.get("color")
            if isinstance(color, str) and re.fullmatch(
                r"#[0-9a-fA-F]{6}|release", color
            ):
                return ["dock", "rgb", color]
        if mode == "battery" and board["id"] in ("power", "power-2"):
            return ["dock", "battery", "-2" if board["id"] == "power-2" else "-l"]
    if kind == "w1" and form.get("confirm") is True:
        if mode == "off":
            return ["w1", "off"]
        if mode == "attach":
            return ["w1", "attach", number(form.get("pin"), wire)]
    if kind == "soft-pwm" and form.get("confirm") is True:
        pin = number(form.get("pin"), outputs)
        if mode == "set":
            hz = number(form.get("hz"), range(1, 1001))
            duty = number(form.get("percent"), range(101))
            if 0 < int(duty) < 100 and min(int(duty), 100 - int(duty)) * 100 < int(hz):
                raise ValueError(
                    "Reduce the frequency or choose a duty cycle closer to 50%."
                )
            return ["soft-pwm", pin, hz, duty]
        if mode == "off":
            return ["gpio", "release", pin]
    if kind == "gpio" and mode in ("get", "input", "direction", "release", "set"):
        if board and mode == "set" and form.get("confirm") is not True:
            raise ValueError("Confirm the output change first.")
        pin = number(form.get("pin"), outputs if board and mode == "set" else pins)
        return ["gpio", mode, pin] + (
            [number(form.get("value"), (0, 1))] if mode == "set" else []
        )
    if kind == "led" and mode == "timer":
        return [
            "led",
            "timer",
            "--on-ms",
            number(form.get("on", 500), range(1, 60001)),
            "--off-ms",
            number(form.get("off", 500), range(1, 60001)),
        ]
    if kind == "led" and mode == "morse":
        message = form.get("message")
        if (
            not isinstance(message, str)
            or not re.fullmatch(r"[a-zA-Z0-9 ]{1,8}", message)
            or not message.strip()
        ):
            raise ValueError("Use up to eight letters A-Z or digits.")
        return ["led", "morse", message, "--unit-ms", "80"]
    if kind == "led" and mode in ("on", "off", "heartbeat"):
        return ["led", mode]
    if (
        kind == "mux"
        and isinstance(mode, str)
        and mode in mux
        and form.get("function") in mux[mode]
        and form.get("confirm") is True
    ):
        return ["mux", "set", mode, form["function"]]
    if kind == "pwm" and mode in ("set", "off"):
        if board and mode == "set" and form.get("confirm") is not True:
            raise ValueError("Confirm the output change first.")
        ch = number(form.get("channel"), pwm)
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
        board
        and board["id"] == "arduino-2"
        and kind == "avr"
        and form.get("confirm") is True
        and board["mux"]["uart1"] == "uart"
    ):
        pad = form.get("pin")
        if not isinstance(pad, str) or not re.fullmatch(
            r"D(?:[2-9]|1[0-3])|A[0-3]", pad
        ):
            raise ValueError("Select D2–D13 or A0–A3.")
        if (
            mode in ("read", "input", "pullup")
            or mode == "analog"
            and pad.startswith("A")
        ):
            return ["arduino", "gpio", mode, pad]
        if mode == "write":
            return ["arduino", "gpio", mode, pad, number(form.get("value"), (0, 1))]
        if mode == "pwm" and pad in ("D3", "D5", "D6", "D9", "D10", "D11"):
            return ["arduino", "gpio", mode, pad, number(form.get("value"), range(256))]
    if (
        kind == "arduino"
        and (board is None or board["id"] == "arduino-2")
        and mode in ("signature", "reset")
        and form.get("confirm") is True
    ):
        return ["arduino", mode]
    raise ValueError("Unsupported hardware command")


def pin_modes():
    return {
        group: read("/sys/bus/platform/devices/omega-mux-" + group + "/mode")
        for group in MUX
    }


def available_pins(modes):
    excluded = read(W1_CONTROL)
    return sorted(
        [
            *(p for p in PINS if str(p) != excluded),
            *(p for p, group in SHARED.items() if modes.get(group) == "gpio"),
        ]
    )


def hardware():
    board = dock_state()
    mux = board["mux"] if board else pin_modes()
    excluded = read(W1_CONTROL)
    pins = (
        [p for p in board["pins"] if str(p) != excluded]
        if board
        else available_pins(mux)
    )
    outputs = [p for p in (board["outputs"] if board else PINS) if p in pins]
    return dict(
        carrier=board,
        pins=pins,
        softPins=outputs,
        pulsing=[pin for pin in outputs if (RUN / f"soft-pwm-{pin}").exists()],
        mux=mux,
        led=read("/sys/class/leds/amber:system/brightness"),
        dock=Path("/dev/ttyS1").exists() and (not board or mux["uart1"] == "uart"),
        modes={
            str(pin): read(f"/sys/class/gpio/gpio{pin}/direction", "unclaimed")
            for pin in pins
        },
    )


async def network(form):
    action = form.get("action")
    if action == "reload":
        # Leave this request's connection alive until its reply is delivered.
        overview = await network({"action": "overview"})
        profiles = overview["ap"]
        if not profiles["persistent"] or not profiles["results"]:
            raise ValueError("Save an access point on a Persistent card first.")
        if overview["status"].get("radioDisabled"):
            raise ValueError("The saved settings disable Wi-Fi. Use UART to change them.")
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
        "enable",
        "disable",
        "remove",
        "edit",
        "set",
    ):
        raise ValueError("Unknown Wi-Fi operation")
    if role == "ap" and action not in ("list", "edit", "set"):
        raise ValueError("Use a serial console to disable the AP.")
    allowed = (
        "role",
        "action",
        "ssid",
        "password",
        "channel",
        "move",
        "hidden",
        "address",
        "bssid",
    )
    if "bssid" in form:
        value = form["bssid"]
        if role != "station" or action not in ("edit", "set") or (
            value is not None and (
                not isinstance(value, str)
                or not re.fullmatch(r"(?:[a-fA-F0-9]{2}:){5}[a-fA-F0-9]{2}",value)
                or int(value[:2],16) & 1 or value=="00:00:00:00:00:00"
            )
        ):
            raise ValueError("Enter a valid router BSSID or leave it empty.")
    if "address" in form and (role != "ap" or not isinstance(form["address"], str)):
        raise ValueError("Use a local address like 192.168.9.1")
    if "hidden" in form and (role != "ap" or type(form["hidden"]) is not bool):
        raise ValueError("Expected a boolean AP visibility setting.")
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


# Hardware operations are explicit. Opening the launcher only inspects device
# nodes. It never probes the bus or toggles an output.
def ports():
    board = dock_state()
    return {
        "carrier": board["id"] if board else None,
        "uart2": Path("/dev/ttyS2").exists()
        and (not board or board["mux"]["uart2"] == "uart"),
        "w1": read(W1_CONTROL),
        "w1pins": [
            p
            for p in (board["w1pins"] if board else PINS)
            if not Path(f"/sys/class/gpio/gpio{p}").exists()
        ],
        "persistent": "Debian ext4 persistent root" in read("/run/omega-origin"),
        "i2c": Path("/dev/i2c-0").exists()
        and (not board or board["mux"]["i2c"] == "i2c"),
        "camera": Path("/dev/video0").exists()
        and Path("/usr/local/sbin/omega-camera").exists(),
        "gps": Path("/dev/ttyACM0").exists(),
        "dock": Path("/dev/ttyS1").exists()
        and (not board or board["mux"]["uart1"] == "uart"),
        "thermometers": sorted(
            p.name
            for p in Path("/sys/bus/w1/devices").glob("28-*")
            if re.fullmatch(r"28-[a-fA-F0-9]{12}", p.name)
        )[:16],
    }


def expansion_command(form):
    kind, mode = form.get("kind"), form.get("mode")
    if form.get("confirm") is not True:
        raise ValueError("Confirm the peripheral operation first.")
    if kind == "qwiic" and mode in ("amg8833", "bme280"):
        addresses = (104, 105) if mode == "amg8833" else (118, 119)
        address = number(form.get("address"), addresses)
        return ["qwiic-exp", "-j", mode, "--address", address]
    if kind == "adc" and mode in ("read", "sample"):
        address = number(form.get("address"), (72, 73))
        ch = "all" if mode == "sample" else number(form.get("channel"), range(4))
        return ["adc-exp", "-j", "-s", hex(int(address)), ch]
    if kind == "power" and mode == "read":
        return ["power-dock2", "-j"]
    if kind == "relay":
        address = number(form.get("address"), range(32, 40))
        prefix = ["relay-exp", "-j", "-a", hex(int(address))]
        if mode == "init":
            return [*prefix, "-i"]
        if mode == "read":
            return [*prefix, "read", "all"]
        if mode == "set":
            ch = number(form.get("channel"), (0, 1))
            return [*prefix, ch, number(form.get("state"), (0, 1))]
    if kind == "servo":
        if mode in ("init", "sleep"):
            return ["pwm-exp", "-j", "-i" if mode == "init" else "-s"]
        if mode == "set":
            driver = number(form.get("channel"), range(16))
            hz = number(form.get("hz"), range(24, 1527))
            duty, delay = form.get("duty"), form.get("delay", 0)
            if not all(
                type(n) in (float, int) and 0 <= n <= 100 for n in (duty, delay)
            ):
                raise ValueError("Expected a percentage from 0 to 100.")
            return ["pwm-exp", "-j", "-f", hz, driver, str(duty), str(delay)]
    if kind == "oled":
        if mode in ("init", "clear"):
            return ["oled-exp", "-j", "-i" if mode == "init" else "-c"]
        if mode == "write":
            value = form.get("text")
            if not isinstance(value, str) or not re.fullmatch(r"[ -~]{1,168}", value):
                raise ValueError(
                    "Use 1 to 168 printable ASCII characters for the OLED."
                )
            col = number(form.get("column"), range(21))
            row = number(form.get("row"), range(8))
            return ["oled-exp", "-j", "--", "cursor", row + "," + col, "write", value]
        if mode == "brightness":
            return [
                "oled-exp",
                "-j",
                "brightness",
                number(form.get("value"), range(256)),
            ]
        if mode in ("dim", "invert", "power"):
            return ["oled-exp", "-j", mode, number(form.get("state"), (0, 1))]
        if mode == "scroll" and form.get("direction") in (
            "left",
            "right",
            "diagonal-left",
            "diagonal-right",
            "stop",
        ):
            return ["oled-exp", "-j", "scroll", form["direction"]]
    raise ValueError("Unknown expansion or operation.")


async def expansion(form):
    name, *argv = expansion_command(form)
    try:
        value = await execute(*argv, binary="/usr/local/sbin/" + name, timeout=14)
        return json.loads(value)
    except (OSError, ValueError):
        raise ValueError(
            "Check the expansion, its I²C address and the connection to the board."
        ) from None


def temperature(name):
    if not isinstance(name, str) or name not in ports()["thermometers"]:
        raise ValueError("Choose an available 1-Wire thermometer.")
    data = read(Path("/sys/bus/w1/devices") / name / "w1_slave")
    if not data or "YES" not in data.splitlines()[0]:
        raise ValueError("No valid temperature sample.")
    result = re.search(r"t=(-?\d+)", data)
    if not result:
        raise ValueError("No valid temperature sample.")
    return {"celsius": int(result[1]) / 1000}


async def serial_read(data):
    port = data.get("port")
    if data.get("confirm") is not True or port not in ("gps", "dock", "uart2"):
        raise ValueError("Select a serial port and confirm the read.")
    rate = number(
        data.get("baud", 9600),
        (1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400),
    )
    return json.loads(
        await execute(
            port, "--baud", rate, binary="/usr/local/sbin/omega-serial", timeout=12
        )
    )


def camera_destination(data):
    if "series" not in data and "frame" not in data:
        return None
    series, frame = data.get("series"), data.get("frame")
    if (
        not isinstance(series, str)
        or not re.fullmatch(r"timelapse-[0-9]{13}", series)
        or type(frame) is not int
        or not 1 <= frame <= 120
    ):
        raise ValueError("Invalid time-lapse frame.")
    if "Debian ext4 persistent root" not in read("/run/omega-origin"):
        raise ValueError("Time-lapse requires a Persistent card.")
    if shutil.disk_usage("/").free < 33 << 20:
        raise ValueError("Leave 32 MiB free on the board.")
    return f"{series}/{frame:04}.jpg"


async def camera(resolution=None):
    args = []
    if resolution is not None:
        if resolution not in ("320x240", "640x480", "800x600", "1280x720"):
            raise ValueError("Choose a listed camera resolution.")
        args = ["--resolution", resolution]
    proc = await asyncio.create_subprocess_exec(
        "/usr/local/sbin/omega-camera",
        *args,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    try:
        image, _ = await asyncio.wait_for(proc.communicate(), 9)
    except (TimeoutError, asyncio.CancelledError):
        if proc.returncode is None:
            proc.kill()
        await proc.wait()
        raise ValueError("Camera timed out.") from None
    if (
        proc.returncode
        or len(image) > 1024 * 1024
        or not image.startswith(b"\xff\xd8")
        or not image.endswith(b"\xff\xd9")
    ):
        raise ValueError("Check the camera connection and MJPEG support.")
    return image


async def settings(form):
    """Only perform the requested local change. Update checks are opt-in."""
    mode = form.get("mode")
    if mode == "clock":
        return json.loads(
            await execute(
                "-j", "time", "status", binary="/usr/local/sbin/onion", timeout=12
            )
        )
    if mode == "zones":
        from zoneinfo import available_timezones

        return {"zones": sorted(available_timezones())}
    if form.get("confirm") is not True:
        raise ValueError("Confirm the settings change first.")
    if mode == "clock-sync":
        try:
            return json.loads(
                await execute(
                    "-j", "time", "sync", binary="/usr/local/sbin/onion", timeout=34
                )
            )
        except ValueError:
            # An offline board can finish the request before it has an NTP
            # source. Read the actual state once without repeating the request.
            return await settings({"mode": "clock"})
    if mode == "release":
        try:
            return json.loads(
                await execute(
                    "-j", "os", "check", binary="/usr/local/sbin/onion", timeout=16
                )
            )
        except (ValueError, OSError):
            raise ValueError(
                "Update check failed. Check the router and system clock."
            ) from None
    if mode == "hostname":
        name = form.get("value")
        if not isinstance(name, str) or not re.fullmatch(
            r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", name
        ):
            raise ValueError("Use 1–63 letters, digits or internal hyphens.")
        args = ["hostname", "set", name]
    elif mode == "timezone":
        zone = form.get("value")
        if (
            not isinstance(zone, str)
            or not re.fullmatch(r"[A-Za-z0-9_+/-]{1,96}", zone)
            or zone.startswith(("-", "/"))
        ):
            raise ValueError("Choose a time zone.")
        args = ["time", "set", zone]
    elif mode == "reboot":
        if form.get("hostname") != platform.node():
            raise ValueError("Type the current hostname to restart.")
        subprocess.Popen(
            ["/bin/sh", "-c", "sleep 3 && exec /sbin/reboot"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return {"ok": True}
    else:
        raise ValueError("Unknown setting.")
    await execute("-j", *args, binary="/usr/local/sbin/onion", timeout=18)
    return system()


# Store the launcher's board-wide choices separately from package files.
# Optional apps remain available offline in the read-only distribution.
APP_STATE = Path("/etc/omegapi-web/desktop.json")
OPTIONAL = frozenset(
    {
        "terminal",
        "editor",
        "calculator",
        "resistor-calculator",
        "oled",
        "relay",
        "servo",
        "adc",
        "power",
        "temperature",
        "qwiic",
        "webcam",
        "gps",
        "serial",
    }
)
CORE = frozenset({"gpio", "pwm", "status", "settings", "wifi", "dock"})


def desktop(form):
    import tempfile

    mode = form.get("mode", "list")
    damaged = False
    try:
        if APP_STATE.is_symlink() or APP_STATE.stat().st_size > 8192:
            raise ValueError("Unexpected desktop settings")
        state = json.loads(APP_STATE.read_text())
        if (
            not isinstance(state, dict)
            or type(state.get("setup")) is not bool
            or not isinstance(state.get("removed"), list)
            or any(not isinstance(name, str) for name in state["removed"])
        ):
            raise ValueError("Invalid app selection")
        removed = set(state["removed"])
        completed = state["setup"] is True
        if not removed <= OPTIONAL:
            raise ValueError("Unknown app selection")
    except FileNotFoundError:
        removed = set()
        completed = False
    except (ValueError, RecursionError):
        # A damaged preference file must not block access to the whole console.
        # Keep the original for the owner until they explicitly reset it.
        removed, completed, damaged = set(), False, True
    if mode != "list":
        if form.get("confirm") is not True:
            raise ValueError("Confirm the desktop change first.")
        if damaged and mode != "restore":
            raise ValueError("Reset the app list in Manage apps first.")
        if APP_STATE.is_symlink():
            raise ValueError("Check the desktop settings path from UART.")
        app = form.get("app")
        if mode == "finish":
            completed = True
        elif mode in ("install", "remove") and isinstance(app, str) and app in OPTIONAL:
            if mode == "install":
                removed.discard(app)
            else:
                removed.add(app)
        elif mode == "restore":
            removed.clear()
        else:
            raise ValueError("Choose an optional application.")
        APP_STATE.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        if damaged:
            # A unique hard link keeps the previous file, even if writing fails.
            folder = Path(tempfile.mkdtemp(dir=APP_STATE.parent, prefix="previous-desktop-"))
            os.link(APP_STATE, folder / "desktop.json", follow_symlinks=False)
        with tempfile.NamedTemporaryFile(
            "w", dir=APP_STATE.parent, delete=False
        ) as handle:
            temp = Path(handle.name)
            try:
                json.dump({"removed": sorted(removed), "setup": completed}, handle)
                handle.flush()
                os.fsync(handle.fileno())
                os.replace(temp, APP_STATE)
            finally:
                temp.unlink(missing_ok=True)
    return {
        "installed": sorted((CORE | OPTIONAL) - removed),
        "optional": sorted(OPTIONAL),
        "setup": completed,
        "recovery": damaged and mode == "list",
    }
