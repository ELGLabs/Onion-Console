# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the shipping UI in a local browser. No credentials or board access."""

import asyncio
import os
import sys
import ssl
import subprocess
import tempfile
from pathlib import Path
from playwright.async_api import async_playwright

WEB = Path(__file__).resolve().parents[1]
SHOTS = os.environ.get("OMEGA_SCREENSHOTS")
sys.path.insert(0, str(WEB))
import server, device, workspace
import tornado.httpserver
from ptyprocess import PtyProcess


async def main():
    with tempfile.TemporaryDirectory() as folder:
        SSLROOT = Path(folder)
        subprocess.run(
            [
                "openssl",
                "req",
                "-x509",
                "-nodes",
                "-days",
                "1",
                "-newkey",
                "rsa:2048",
                "-subj",
                "/CN=localhost",
                "-addext",
                "subjectAltName=IP:127.0.0.1",
                "-keyout",
                str(SSLROOT / "key.pem"),
                "-out",
                str(SSLROOT / "cert.pem"),
            ],
            check=True,
            capture_output=True,
        )
        if SHOTS:
            Path(SHOTS).mkdir(parents=True, exist_ok=True)
        workspace.ROOT = Path(folder) / "OmegaPI"
        device.APP_STATE = Path(folder) / "desktop.json"
        server.passwd_changed = lambda: 123
        server.authenticated = lambda pw: pw == "board-test"
        from tornado.netutil import bind_sockets

        sockets = bind_sockets(0, address="127.0.0.1")
        server.HOST = "127.0.0.1:" + str(sockets[0].getsockname()[1])
        server.ORIGIN = "https://" + server.HOST
        server.CSP = server.CSP.replace("wss://192.168.3.1", "wss://" + server.HOST)
        server.BASE = WEB / "dist"
        device.system = lambda: dict(
            hostname="omegapi",
            kernel="7.4.0-omegapi",
            debian="12.15",
            version="0.7.0",
            dockProfile="Arduino Dock 2",
            persistent=True,
            arch="mipsel",
            root=["/dev/mmcblk0p2", "/", "ext4"],
            uptime=19887,
            load=0.1,
            ssid="Omega-12AB",
            devices={
                "Wi-Fi": True,
                "GPIO": True,
                "UART1": True,
                "USB": True,
                "Ethernet": True,
            },
            usb=[dict(kind="ext4", path="/mnt/sda1", readonly=True)],
            ethernet=dict(mode="host", saved="off", carrier=True),
            total=1536 << 20,
            free=1100 << 20,
            memory={"MemTotal": 128 << 20, "MemAvailable": 80 << 20},
            zone="Asia/Ho_Chi_Minh",
        )
        samples = [
            {
                "ssid": "Example network",
                "channel": 6,
                "signal": -55,
                "encryption": "psk2",
            }
        ]

        hotspot = {"ssid": "Omega-12AB", "channel": 6, "address": "192.168.3.1"}
        radio_state = {}

        async def network(data):
            if data["action"] == "set" and data.get("role") == "station":
                assert data["ssid"] == "Example network"
                assert data.get("bssid") == "02:00:00:00:00:af"
            if data["action"] == "set" and data.get("role") == "ap":
                assert "password" not in data
                hotspot["address"] = data["address"]
                return {"results": [hotspot]}
            if data["action"] == "overview":
                return {
                    "status": {
                        "ap": "Omega-12AB",
                        "address": "192.168.3.1",
                        "local": "omega-12ab.local",
                        "station": "Upstream",
                        "signal": -87,
                        "route": True,
                        "routerAddress": "192.0.2.1",
                        "apChannel": 8,
                        "sharing": True,
                        "ssh": True,
                        "persistent": True,
                        **radio_state,
                    },
                    "ap": {"results": [hotspot]},
                    "saved": {"results": samples},
                }
            if data["action"] == "status":
                return {
                    "ap": "Omega-12AB",
                    "station": "Sample",
                    "ssh": True,
                    "persistent": True,
                }
            if data["action"] == "list" and data.get("role") == "ap":
                return {"results": [{"ssid": "Omega-12AB", "channel": 6}]}
            return {"results": samples if data["action"] in ("list", "scan") else []}

        wire_pin = "off"
        carrier = "arduino-2"
        switches = []
        if device.omega_docks:
            tables = device.omega_docks
            platform = Path(folder) / "platform"
            wire = Path(folder) / "w1"
            wire.write_text(wire_pin)
            device.W1_CONTROL = str(wire)
            for key, (_, modes) in tables.GROUPS.items():
                mode = tables.file_for(key, platform)
                mode.parent.mkdir(parents=True)
                mode.write_text(modes[0])
                mode.with_name("modes").write_text(" ".join(modes))
            device.dock_state = lambda: tables.snapshot(carrier, platform, wire)

        async def fake_execute(*args, **kw):
            nonlocal wire_pin, carrier
            if args[0] == "--expect-dock":
                assert args[1] == carrier
                args = args[2:]
                switches.append(args)
                if args[:2] == ("dock", "set"):
                    carrier = args[2]
                elif args[:2] == ("arduino", "gpio"):
                    return "517" if args[2] == "analog" else "1"
                elif args[:2] == ("mux", "set"):
                    tables.file_for(args[2], platform).write_text(args[3])
            if args[0] == "w1":
                wire_pin = args[2] if args[1] == "attach" else "off"
                if device.omega_docks:
                    wire.write_text(wire_pin)
                return wire_pin
            return "1" if args[0] == "gpio" else "Updated"

        if device.omega_docks:
            hardware = device.hardware
            device.hardware = lambda: {**hardware(), "dock": True}
        device.network = network
        device.execute = fake_execute
        read = device.read
        device.read = lambda path, default="": (
            "Debian ext4 persistent root"
            if path == "/run/omega-origin"
            else read(path, default)
        )
        device.ports = lambda: dict(
            carrier=carrier if device.omega_docks else None,
            w1=wire_pin,
            w1pins=[0, 1, 2, 3, 14, 35, 36, 37],
            i2c=True,
            camera=True,
            gps=True,
            dock=True,
            persistent=True,
            thermometers=["28-123456789abc"],
        )
        device.temperature = lambda name: dict(celsius=23.42)

        photo_sizes = []

        async def test_picture(resolution=None):
            photo_sizes.append(resolution)
            return (WEB / "dist/public/sunset.webp").read_bytes()

        async def test_serial(params):
            if params["port"] == "gps":
                return {
                    "signal": True,
                    "latitude": 12.5,
                    "longitude": -34.25,
                    "satellites": 7,
                    "speed": 0,
                    "course": 274.2,
                }
            return {"text": "Arduino test input"}

        async def mocksettings(data):
            if data["mode"] in ("clock", "clock-sync"):
                if data["mode"] == "clock-sync":
                    assert data["confirm"] is True
                return dict(
                    local="2026-12-27T08:30:00+07:00",
                    running=True,
                    available=True,
                    synchronized=True,
                )
            if data["mode"] == "zones":
                return {"zones": ["Asia/Ho_Chi_Minh", "Etc/UTC"]}
            if data["mode"] == "release":
                return {
                    "available": "0.7.0",
                    "installed": "0.7.0",
                    "update": False,
                    "url": "https://github.com/ELGLabs/OmegaPI/releases/tag/v0.7.0",
                }
            raise ValueError("Unexpected settings change")

        device.settings = mocksettings
        device.serial_read = test_serial
        device.camera = test_picture
        expansion_calls = []

        async def demo_expansion(req):
            expansion_calls.append(device.expansion_command(req))
            if req["kind"] == "qwiic":
                if req["mode"] == "amg8833":
                    return {"pixels": [i / 4 + 18 for i in range(64)]}
                return {"celsius": 25.08, "humidity": 48.3, "hPa": 1006.53}
            if req["kind"] in ["adc", "power"]:
                if req["mode"] == "sample":
                    return {"volts": [0.12, 0.5, 0.77, 2.86]}
                return {"voltage": 2.86}
            if req["kind"] == "relay" and req["mode"] == "read":
                return {"RELAY0": "ON", "RELAY1": "OFF"}
            return {"success": True}

        device.expansion = demo_expansion
        original = PtyProcess.spawn

        def sample_login(cmd, **kw):
            assert cmd == ["/bin/login"]
            return original(["/bin/cat"], env={"TERM": "xterm-256color"})

        server.PtyProcess.spawn = sample_login
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(SSLROOT / "cert.pem", SSLROOT / "key.pem")
        http = tornado.httpserver.HTTPServer(server.application(), ssl_options=ctx)
        http.add_sockets(sockets)
        try:
            async with async_playwright() as pw:
                browser = await pw.chromium.launch(
                    executable_path=os.environ.get("CHROMIUM"), headless=True
                )
                page = await browser.new_page(
                    ignore_https_errors=True,
                    viewport={"width": 393, "height": 851},
                    locale="en-US",
                    is_mobile=True,
                    has_touch=True,
                    user_agent=pw.devices["Pixel 5"]["user_agent"],
                )
                page.set_default_timeout(8000)
                errs = []
                page.on("pageerror", lambda e: errs.append(str(e)))
                page.on(
                    "console",
                    lambda msg: (
                        errs.append(msg.text)
                        if msg.type == "error"
                        and "401" not in msg.text
                        and "ERR_FAILED" not in msg.text
                        else None
                    ),
                )
                page.on("dialog", lambda dialog: asyncio.create_task(dialog.accept()))

                async def shot(label):
                    await page.wait_for_timeout(300)
                    if SHOTS:
                        await page.screenshot(path=Path(SHOTS) / (label + ".png"))

                async def button(text):
                    await page.get_by_role(
                        "button", name=text, exact=True
                    ).first.click()

                async def login():
                    await page.locator("#login [type=password]").fill("board-test")
                    await button("Sign in")
                    await page.locator("#launcher").wait_for(state="visible")

                async def check_launcher():
                    await page.evaluate("document.fonts.ready")
                    errors = await page.locator("#launcher").evaluate(
                        """launcher => {
                          const items = [...launcher.querySelectorAll('.home-heading,#apps button,footer')];
                          const boxes = items.map(item => item.getBoundingClientRect());
                          return items.filter((item,i) => {
                            const a=boxes[i];
                            if(!a.width || !a.height || item.scrollWidth > item.clientWidth + 2)return true;
                            return boxes.slice(0,i).some(b=>a.left<b.right-1 && b.left<a.right-1 &&
                              a.top<b.bottom-1 && b.top<a.bottom-1);
                          }).map(item => item.dataset.app || item.tagName);
                        }"""
                    )
                    assert not errors, (page.viewport_size, errors)

                async def check_android_input():
                    # Replay Android soft keyboard events on the dummy cat PTY.
                    # Check outgoing bytes, since cat and the line discipline both echo.
                    sent = []
                    page.on(
                        "websocket",
                        lambda ws: ws.on(
                            "framesent",
                            lambda data: (
                                sent.append(data) if isinstance(data, bytes) else None
                            ),
                        ),
                    )
                    await page.locator('#apps [data-app="terminal"]').click()
                    await (
                        page.locator(".termbar")
                        .get_by_text("Connected", exact=True)
                        .wait_for()
                    )
                    await page.locator(".xterm-helper-textarea").evaluate(
                        """input => {
                            for(const data of 'OmegaPI 20'){
                              const key={key:'Unidentified',keyCode:229,bubbles:true};
                              input.dispatchEvent(new KeyboardEvent('keydown',key));
                              input.value+=data;
                              input.dispatchEvent(new InputEvent('input',{
                                inputType:'insertText',data,bubbles:true,composed:true
                              }));
                              input.dispatchEvent(new KeyboardEvent('keyup',key));
                            }
                        }"""
                    )
                    await page.wait_for_timeout(110)
                    await page.keyboard.press("Backspace")
                    await page.keyboard.press("Enter")
                    await page.wait_for_timeout(180)
                    assert b"".join(sent) == b"OmegaPI 20\x7f\r", sent
                    sent.clear()
                    await page.locator(".xterm-helper-textarea").evaluate(
                        """input => {
                            const key={key:'Unidentified',keyCode:229,bubbles:true};
                            input.dispatchEvent(new KeyboardEvent('keydown',key));
                            input.dispatchEvent(new CompositionEvent("compositionstart"));
                            const data = 'Điện';
                            input.dispatchEvent(new CompositionEvent("compositionupdate",{data}));
                            input.value += data;
                            input.dispatchEvent(new InputEvent('input',{
                              inputType:'insertCompositionText',data,isComposing:true,bubbles:true
                            }));
                            input.dispatchEvent(new CompositionEvent("compositionend",{data}));
                            input.dispatchEvent(new KeyboardEvent('keyup',key));
                        }"""
                    )
                    await page.wait_for_timeout(120)
                    await page.locator(".xterm-helper-textarea").evaluate(
                        """input => {
                            const clip=new DataTransfer();
                            clip.setData('text/plain',' áp 3.3 V');
                            input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clip,bubbles:true}));
                        }"""
                    )
                    await page.wait_for_timeout(120)
                    assert b"".join(sent) == "Điện áp 3.3 V".encode(), sent
                    for height in (290, 122, 64):
                        await page.set_viewport_size({"width": 860, "height": height})
                        await page.wait_for_timeout(140)
                        box = await page.locator(".terminal .console").bounding_box()
                        assert (
                            box
                            and box["height"] >= 45
                            and box["y"] + box["height"] <= height + 1
                        ), (height, box)
                    await page.set_viewport_size({"width": 393, "height": 851})
                    await button("Home")

                calls = {}

                async def flaky(route):
                    req = route.request
                    key = req.url.split("/")[-1]
                    if key == "wifi":
                        key = req.post_data_json["action"]
                    calls[key] = calls.get(key, 0) + 1
                    if (
                        key in ("overview", "hardware", "files", "status", "scan")
                        and calls[key] == 1
                    ):
                        await route.abort("failed")
                    else:
                        await route.continue_()

                await page.route("**/api/*", flaky)
                await page.goto(server.ORIGIN + "/")
                await shot("login")
                await page.locator("#login [type=password]").focus()
                await page.set_viewport_size({"width": 393, "height": 456})
                await shot("login-keyboard")
                for selector in ("#login [type=password]", "#login button"):
                    field = await page.locator(selector).bounding_box()
                    assert (
                        field
                        and field["y"] >= 0
                        and field["y"] + field["height"] <= 456
                    ), field
                await login()
                await page.set_viewport_size({"width": 393, "height": 851})
                await check_launcher()
                await shot("home")
                await page.evaluate("document.fonts.ready")
                resources = await page.evaluate(
                    """performance.getEntriesByType("resource").map(r=>[r.name, r.encodedBodySize])"""
                )
                assert all(url.startswith(server.ORIGIN + "/") for url, _ in resources)
                assert not any(
                    any(
                        name in url
                        for name in (
                            "xterm.js",
                            "codemirror",
                            "peripherals.js",
                            "editor.js",
                            "docks.js",
                            "docks.css",
                        )
                    )
                    for url, _ in resources
                )
                print("Initial resource bytes", sum(size for _, size in resources))
                assert sum(size for _, size in resources) < 128 * 1024
                await check_android_input()
                device.APP_STATE.write_bytes(b"{")
                await page.reload()
                await page.locator("#launcher").wait_for()
                await button("Manage apps")
                await button("Reset app list")
                await page.locator("dialog").wait_for(state="hidden")
                assert next(device.APP_STATE.parent.glob("previous-desktop-*/desktop.json")).read_bytes() == b"{"
                await button("Setup")
                await page.locator("dialog").get_by_text("Choose your Dock").wait_for()
                await page.locator("dialog").get_by_text("Selected profile: Arduino Dock 2.",exact=False).wait_for()
                assert await page.locator("dialog .setup-action").count() == 3
                await shot("setup-guide")
                assert await page.locator("dialog").evaluate("x=>x.scrollWidth<=x.clientWidth")
                await button("Finish setup")
                await page.locator("#setup").wait_for(state="hidden")
                await button("Manage apps")
                await button("Remove Calculator")
                await page.get_by_role(
                    "button", name="Install Calculator", exact=True
                ).wait_for()
                assert not await page.locator(
                    '#apps button[data-app="calculator"]'
                ).count()
                await button("Install Calculator")
                await page.get_by_role(
                    "button", name="Remove Calculator", exact=True
                ).wait_for()
                await button("Save layout")
                await page.locator('#apps button[data-app="calculator"]').wait_for()
                for app in [
                    "status",
                    "wifi",
                    "terminal",
                    "gpio",
                    "dock",
                    "settings",
                    "pwm",
                    "calculator",
                    "resistor-calculator",
                    "editor",
                ]:
                    await page.locator(f'#apps button[data-app="{app}"]').click()
                    await page.wait_for_timeout(140)
                    if app == "terminal":
                        await (
                            page.locator(".termbar")
                            .get_by_text("Connected", exact=True)
                            .wait_for()
                        )
                        await page.keyboard.type("Hello")
                        await page.keyboard.press("Enter")
                        await page.get_by_text("Hello", exact=False).first.wait_for(
                            state="attached"
                        )
                    if app == "status":
                        await page.get_by_text("/mnt/sda1", exact=True).wait_for()
                        await page.get_by_text("Read only", exact=True).wait_for()
                        await page.get_by_text("DHCP host", exact=True).wait_for()
                    if app == "settings":
                        await button("Open setup guide")
                        await page.locator("dialog").get_by_text("Set up your Omega").wait_for()
                        await button("Later")
                        await button("Check board clock")
                        await page.get_by_text("Synchronized", exact=True).wait_for()
                        await button("Sync now")
                        await page.locator("dialog").get_by_text("Sync now",exact=True).click()
                        await page.get_by_text("Synchronized", exact=True).wait_for()
                        await button("Choose time zone")
                        await page.get_by_text("Save time zone", exact=True).wait_for()
                        await button("Check for updates")
                        await page.get_by_text(
                            "Open release on GitHub", exact=True
                        ).wait_for()
                        await button("Restart board")
                        await (
                            page.locator("dialog")
                            .get_by_text("Cancel", exact=True)
                            .click()
                        )
                    if app == "wifi":
                        await page.get_by_text("Weak signal.", exact=False).wait_for()
                        await page.get_by_text("192.0.2.1",exact=True).wait_for()
                        await page.get_by_text("Active channel",exact=True).wait_for()
                        await button("Scan networks")
                        await page.get_by_text("-55 dBm", exact=False).first.wait_for()
                    if app == "dock" and device.omega_docks:
                        await page.locator(".avr-controls select").select_option("A2")
                        await button("ADC read")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await page.get_by_text("A2 · 517 / 1023", exact=True).wait_for()
                        assert switches[-1] == ("arduino", "gpio", "analog", "A2")
                        await page.locator(".avr-controls select").select_option("D3")
                        await button("Apply PWM")
                        await (
                            page.locator("dialog")
                            .get_by_text("Cancel", exact=True)
                            .click()
                        )
                        assert switches[-1] == ("arduino", "gpio", "analog", "A2")
                    if app == "pwm":
                        await button("Start pulses")
                        await (
                            page.locator("dialog")
                            .get_by_text("Cancel", exact=True)
                            .click()
                        )
                        await button("Start pulses")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await page.get_by_text("GPIO14 updated.", exact=True).wait_for()
                    if app == "gpio":
                        await page.get_by_text("GPIO14", exact=True).wait_for()
                        if device.omega_docks:
                            assert not switches
                            pads = page.locator(".contact")
                            assert await pads.count() == 30
                            assert await pads.nth(9).get_attribute("data-pad") == "GND"
                            await pads.nth(9).click()
                            assert not await page.locator(
                                ".pin-inspector .line-control"
                            ).count()
                            await pads.nth(27).click()
                            assert not switches
                            await page.locator(".pads").evaluate(
                                "node=>node.scrollIntoView({block:'start'})"
                            )
                            await shot("dock-android")
                            await page.set_viewport_size({"width": 1280, "height": 780})
                            await page.locator(".dock-content").evaluate(
                                "node=>node.scrollIntoView({block:'start'})"
                            )
                            await shot("dock-desktop")
                            await page.set_viewport_size({"width": 393, "height": 851})
                        await button("Blink once")
                        await page.get_by_text(
                            "Message complete.", exact=True
                        ).wait_for()
                        await button("timer")
                        await page.get_by_text(
                            "LED set to timer.", exact=True
                        ).wait_for()
                        await button("Read")
                        await (
                            page.locator(".row .status-label")
                            .filter(has_text="High")
                            .first.wait_for()
                        )
                        if device.omega_docks:

                            async def switch_dock(value):
                                target = page.locator(
                                    ".dock-content .dock-select select"
                                ).first
                                await target.select_option(value)
                                await button("Use this Dock")
                                await (
                                    page.locator("dialog")
                                    .get_by_text("Use this Dock", exact=True)
                                    .click()
                                )
                                await page.locator(
                                    f".dock-content[data-profile='{value}'] .dock-select button.primary:disabled"
                                ).wait_for()
                                assert carrier == value
                                assert await target.input_value() == value

                            await switch_dock("power")
                            assert await pads.nth(8).get_attribute("data-pad") == "GND"
                            await button("Show battery level")
                            await (
                                page.locator("dialog")
                                .get_by_text("Cancel", exact=True)
                                .click()
                            )
                            assert switches[-1][0:2] == ("dock", "set")
                            await switch_dock("power-2")
                            assert await pads.nth(9).get_attribute("data-pad") == "19"
                            await button("Show battery level")
                            await (
                                page.locator("dialog")
                                .get_by_text("Confirm", exact=True)
                                .click()
                            )
                            await page.get_by_text(
                                "Indicator activated.", exact=True
                            ).wait_for()
                            assert switches[-1] == ("dock", "battery", "-2")
                            await switch_dock("expansion")
                            await button("Set color")
                            await (
                                page.locator("dialog")
                                .get_by_text("Confirm", exact=True)
                                .click()
                            )
                            await page.wait_for_timeout(150)
                            assert switches[-1] == ("dock", "rgb", "#c83f6c"), switches
                            await pads.nth(10).click()
                            target = page.locator(".pin-inspector select").last
                            await target.select_option("gpio")
                            await (
                                page.locator(".pin-inspector")
                                .get_by_text("Switch", exact=True)
                                .click()
                            )
                            await (
                                page.locator("dialog")
                                .get_by_text("Switch pins", exact=True)
                                .click()
                            )
                            await page.locator(".contact.free[data-pad='4']").wait_for()
                            assert switches[-1] == ("mux", "set", "i2c", "gpio")
                            await pads.nth(10).click()
                            await target.select_option("i2c")
                            await (
                                page.locator(".pin-inspector")
                                .get_by_text("Switch", exact=True)
                                .click()
                            )
                            await (
                                page.locator("dialog")
                                .get_by_text("Switch pins", exact=True)
                                .click()
                            )
                            await page.locator(
                                ".contact.shared[data-pad='4']"
                            ).wait_for()
                            await page.set_viewport_size({"width": 320, "height": 640})
                            for profile, count in [
                                ("breadboard", 32),
                                ("omega2s", 63),
                                ("omega2", 32),
                                ("mini", 0),
                                ("arduino", 0),
                                ("arduino-2", 30),
                            ]:
                                await switch_dock(profile)
                                assert await pads.count() == count
                                assert await page.locator(".dock-content").evaluate(
                                    "e=>e.scrollWidth<=e.clientWidth+1"
                                )
                            await page.set_viewport_size({"width": 393, "height": 851})
                            print(
                                "Dock profiles, contacts, RGB, power and I2C switching passed"
                            )
                    if app == "editor":
                        await button("New file")
                        await page.locator("dialog input").fill("hello.txt")
                        await button("Open editor")
                        await page.locator("textarea[aria-label='File contents']").fill(
                            "Hello Omega"
                        )
                        await button("Save file")
                        await page.wait_for_timeout(350)
                        await button("Files")
                        await (
                            page.locator(".entries .file-name")
                            .filter(has_text="hello.txt")
                            .first.wait_for()
                        )
                        assert (
                            workspace.ROOT / "hello.txt"
                        ).read_text() == "Hello Omega"
                        await button("New file")
                        await page.locator("dialog input").fill("config.py")
                        await button("Open editor")
                        await page.locator(".CodeMirror").wait_for()
                        assert await page.locator(".CodeMirror textarea").count()
                        await page.locator(".CodeMirror").click()
                        await page.keyboard.type("print(42)")
                        await page.locator(".cm-number").first.wait_for()
                        await button("Split view")
                        assert await page.locator(".code-pane").count() == 2
                        await button("Single view")
                        await button("Save file")
                        await page.wait_for_timeout(380)
                        assert (workspace.ROOT / "config.py").read_text() == "print(42)"
                        await button("Files")
                        await page.get_by_placeholder("Filter files").fill("hello")
                        assert await page.locator(".entries .file-name").count() == 1
                    await shot(app)
                    await button("Home")
                assert (
                    calls["overview"] == 2 and calls["scan"] == 2 and calls["save"] == 2
                )
                print("Mobile API counters", calls)
                await (
                    page.locator("#apps button").filter(has_text="Wi-Fi").first.click()
                )
                await page.get_by_text("On via Wi-Fi", exact=True).wait_for()
                await button("Choose")
                assert (
                    await page.locator(
                        ".view:not([hidden]) input[type=text]"
                    ).first.input_value()
                    == "Example network"
                )
                await page.locator(
                    ".view:not([hidden]) input[type=password]"
                ).first.fill("test-network")
                await page.get_by_text("Choose a specific router radio",exact=True).click()
                await page.get_by_label("Router BSSID").fill("02:00:00:00:00:af")
                await button("Save network")
                await page.get_by_text("Ready to apply", exact=True).wait_for()
                await button("Apply changes")
                await (
                    page.locator("dialog")
                    .get_by_text("Restart Wi-Fi?", exact=True)
                    .wait_for()
                )
                await page.locator("dialog").get_by_text("Cancel", exact=True).click()
                assert calls.get("reload", 0) == 0
                assert calls["set"] == 1
                address = page.get_by_label("Access point IP")
                await address.fill("192.168.999.1")
                await button("Save access point")
                assert calls["set"] == 1
                await address.fill("192.168.9.1")
                await button("Save access point")
                await page.get_by_text(
                    "After reconnecting, open https://192.168.9.1/", exact=False
                ).wait_for()
                assert calls["set"] == 2 and calls.get("reload", 0) == 0
                radio_state.update(
                    station=None, sharing=False, signal=None, route=False,
                    pending=True, stationFailed=True,
                )
                await button("Refresh status")
                await page.get_by_text("Local Wi-Fi is available.", exact=False).wait_for()
                await page.get_by_text("Ready to apply", exact=True).wait_for()
                radio_state.update(pending=False, radioDisabled=True)
                await button("Refresh status")
                await page.get_by_text("Use UART to change them.", exact=False).wait_for()
                assert not await page.get_by_role("button", name="Apply changes", exact=True).count()
                assert not await page.get_by_text("Ready to apply", exact=True).count()
                radio_state.clear()
                await button("Refresh status")
                await page.get_by_text("On via Wi-Fi", exact=True).wait_for()
                await button("Home")
                await shot("all")
                for name in (
                    "relay",
                    "oled",
                    "servo",
                    "power",
                    "adc",
                    "qwiic",
                    "temperature",
                    "serial",
                    "webcam",
                    "gps",
                ):
                    await page.locator(f'#apps button[data-app="{name}"]').click()
                    body = page.locator("section.view:not([hidden])")
                    await body.locator(".box").first.wait_for()
                    assert not await body.locator(".error:visible").count()
                    before = len(expansion_calls)
                    if name == "relay":
                        await button("Read both relays")
                        await page.get_by_text(
                            "Channel 0 is on", exact=False
                        ).wait_for()
                        await button("Turn on")
                        await (
                            page.locator("dialog")
                            .get_by_text("Cancel", exact=True)
                            .click()
                        )
                        assert len(expansion_calls) == before + 1
                    if name == "oled":
                        await body.locator("input[type=text]").fill("OLED OK")
                        await button("Write to display")
                        await page.get_by_text(
                            "Operation completed.", exact=True
                        ).first.wait_for()
                        assert expansion_calls[-1][-1] == "OLED OK"
                    if name == "servo":
                        await button("Apply output")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await body.get_by_text(
                            "Operation completed.", exact=True
                        ).wait_for()
                    if name in ("adc", "power"):
                        await button(
                            "Read voltage" if name == "adc" else "Read battery"
                        )
                        await body.get_by_text("2.86 V", exact=True).wait_for()
                        if name == "adc":
                            await button("Start monitoring")
                            await body.get_by_text(
                                "Last 2 samples", exact=False
                            ).wait_for()
                            await button("Stop monitoring")
                            assert await body.locator(".adc-plot").is_visible()
                            async with page.expect_download() as export:
                                await button("Download CSV")
                            download = await export.value
                            assert (
                                (await download.path())
                                .read_text()
                                .startswith("UTC,A0_V,A1_V,A2_V,A3_V")
                            )
                    if name == "temperature":
                        await button("Attach bus")
                        await (
                            page.locator("dialog")
                            .get_by_text("Cancel", exact=True)
                            .click()
                        )
                        assert wire_pin == "off"
                        await button("Attach bus")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await body.get_by_text("GPIO14", exact=True).wait_for()
                        await button("Read temperature")
                        await body.get_by_text("23.42 °C", exact=True).wait_for()
                        await button("Release bus")
                        await (
                            page.locator("dialog")
                            .get_by_text("Release bus", exact=True)
                            .click()
                        )
                        await body.get_by_text("Attach bus", exact=True).wait_for()
                        assert wire_pin == "off"
                    if name == "qwiic":
                        await button("Read sensor")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await body.get_by_text("25.08 °C", exact=True).wait_for()
                        await button("Read thermal grid")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await body.locator(".thermal button").last.wait_for()
                        assert await body.locator(".thermal button").count() == 64
                        await body.locator(".thermal button").last.click()
                        await body.get_by_text(
                            "Pixel 8, 8 · 33.75 °C", exact=True
                        ).wait_for()
                    if name == "serial":
                        await button("Read sample")
                        await body.get_by_text("Arduino test input").wait_for()
                    if name == "gps":
                        await button("Read fix")
                        await body.get_by_text("-34.25").wait_for()
                        await body.get_by_text("0 km/h",exact=True).wait_for()
                        await body.get_by_text("274.2°",exact=True).wait_for()
                    if name == "webcam":
                        sizes = page.get_by_label("Photo resolution", exact=True)
                        await sizes.select_option("320x240")
                        await button("Take photo")
                        await body.locator("img.preview").wait_for()
                        assert photo_sizes[-1] == "320x240"
                        await button("Live view")
                        await page.wait_for_timeout(850)
                        assert await sizes.is_disabled()
                        assert calls.get("camera", 0) >= 3
                        await button("Stop preview")
                        await page.get_by_label("Photos", exact=True).fill("2")
                        await page.get_by_label("Seconds between shots").fill("2")
                        await button("Start time-lapse")
                        await (
                            page.locator("dialog")
                            .get_by_text("Confirm", exact=True)
                            .click()
                        )
                        await page.get_by_text(
                            "Saved 2 of 2 in", exact=False
                        ).wait_for()
                        assert len(list(workspace.ROOT.glob("timelapse-*/*.jpg"))) == 2
                        assert photo_sizes[-2:] == ["320x240", "320x240"]
                        assert await sizes.is_enabled()
                    await shot("peripheral-" + name)
                    await button("Home")
                print("Simulated expansion commands", len(expansion_calls))
                assert (
                    len(
                        [
                            c
                            for c in expansion_calls
                            if c[-1] != "all" or c[0] != "adc-exp"
                        ]
                    )
                    == 7
                )
                for width, height in [
                    (1440, 900),
                    (1024, 768),
                    (820, 1180),
                    (768, 1024),
                    (844, 340),
                    (390, 844),
                    (320, 700),
                ]:
                    await page.set_viewport_size({"width": width, "height": height})
                    await button("Home")
                    assert await page.locator("#launcher").evaluate(
                        "node => node.scrollTop === 0"
                    )
                    await shot("home-" + str(width))
                    await check_launcher()
                    for name in (
                        "Wi-Fi",
                        "GPIO Tool",
                        "Files & Editor",
                        "Terminal",
                        "System",
                        "Settings",
                        "PWM Control",
                        "Calculator",
                        "Resistor Calculator",
                        "Arduino Dock",
                    ):
                        await (
                            page.locator("#apps button")
                            .filter(has_text=name)
                            .first.click()
                        )
                        await page.wait_for_timeout(35)
                        over = await page.evaluate(
                            "Array.from(document.querySelectorAll('.view:not([hidden]) .content,.view:not([hidden]),#views,header,body')).filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth-e.clientWidth])"
                        )
                        if over:
                            errs.append((width, name, over))
                        if width == 390 and name in (
                            "Wi-Fi",
                            "GPIO Tool",
                            "Files & Editor",
                            "Terminal",
                            "System",
                        ):
                            await shot(name.split()[0] + "-phone")
                        await button("Home")
                await button("Sign out")
                await page.locator("dialog button.primary").click()
                await page.locator("#login").wait_for()
                await shot("login-small")
                await page.set_viewport_size({"width": 1440, "height": 900})
                await shot("login-desktop")
                async with page.expect_navigation():
                    await page.locator("#welcome .language").click()
                assert await page.locator("html").get_attribute("lang") == "vi"
                await page.locator("#login [type=password]").fill("board-test")
                await button("Đăng nhập")
                await page.locator("#launcher").wait_for(state="visible")
                await shot("vi-home")
                await page.set_viewport_size({"width": 360, "height": 765})
                await check_launcher()
                for name in [
                    "terminal",
                    "wifi",
                    "editor",
                    "gpio",
                    "pwm",
                    "status",
                    "settings",
                    "dock",
                    "calculator",
                    "resistor-calculator",
                    "oled",
                    "relay",
                    "power",
                    "adc",
                    "servo",
                    "temperature",
                    "webcam",
                    "gps",
                    "serial",
                    "qwiic",
                ]:
                    await page.locator(f'#apps button[data-app="{name}"]').click()
                    await page.wait_for_timeout(260)
                    if name == "settings":
                        await button("Kiểm tra giờ trên bo")
                        await page.get_by_text("Đã đồng bộ", exact=True).wait_for()
                    if name == "status":
                        await page.get_by_text("Ổ USB", exact=True).wait_for()
                        await page.get_by_text("Chỉ đọc", exact=True).wait_for()
                        await page.get_by_text(
                            "Lần khởi động sau", exact=True
                        ).wait_for()
                    await shot("vi-" + name)
                    over = await page.evaluate(
                        "Array.from(document.querySelectorAll('.view:not([hidden]) .content,.view:not([hidden]),#views,header,body')).filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth-e.clientWidth])"
                    )
                    if over:
                        errs.append(("vi", name, over))
                    await page.locator("#home").click()
                await shot("vi-phone")
                await page.close()
                page = await browser.new_page(
                    ignore_https_errors=True,
                    viewport={"width": 1440, "height": 900},
                    locale="en-US",
                )
                page.set_default_timeout(8000)
                page.on("pageerror", lambda e: errs.append(str(e)))
                await page.goto(server.ORIGIN + "/")
                await login()
                await check_launcher()
                await shot("desktop")
                await page.locator('#apps [data-app="terminal"]').click()
                await (
                    page.locator(".termbar")
                    .get_by_text("Connected", exact=True)
                    .wait_for()
                )
                await page.keyboard.type("Desktop-42")
                await page.keyboard.press("Enter")
                await page.get_by_text("Desktop-42", exact=False).first.wait_for(
                    state="attached"
                )
                await button("Home")
                await page.locator('#apps [data-app="editor"]').click()
                await page.locator(".file-name").filter(has_text="config.py").click()
                await page.locator(".cm-number").first.wait_for()
                await page.set_viewport_size({"width": 990, "height": 660})
                await shot("desktop-editor")
                print("Errors", errs, flush=True)
                assert not errs
                print("Chrome desktop, tablet and mobile tests passed")
                await browser.close()
        finally:
            http.stop()


if __name__ == "__main__":
    asyncio.run(main())
