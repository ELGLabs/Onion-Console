# SPDX-License-Identifier: AGPL-3.0-only
"""Hardware operations must be explicit and constrained to the selected bus."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import device


class Expansions(unittest.IsolatedAsyncioTestCase):
    async def test_camera_options_are_a_fixed_set_of_sizes(self):
        with patch.object(device.asyncio, "create_subprocess_exec") as launch:
            for value in ("", 10, [], True, "640x480 --capture", "1920x1080"):
                with self.assertRaises(ValueError):
                    await device.camera(value)
            launch.assert_not_awaited()
            launch.return_value.returncode = 0
            launch.return_value.communicate.return_value = (b"\xff\xd8abc\xff\xd9", b"")
            await device.camera()
            self.assertEqual(launch.await_args.args, ("/usr/local/sbin/omega-camera",))
            await device.camera("320x240")
            self.assertEqual(launch.await_args.args[1:], ("--resolution", "320x240"))

    def test_camera_series_writes_only_numbered_workspace_frames(self):
        sample = {"series": "timelapse-1672531200000", "frame": 1}
        self.assertIsNone(device.camera_destination({"confirm": True}))
        with patch.object(device, "read", return_value="RAM"):
            with self.assertRaisesRegex(ValueError, "Persistent"):
                device.camera_destination(sample)
        with (
            patch.object(device, "read", return_value="Debian ext4 persistent root"),
            patch.object(device.shutil, "disk_usage") as space,
        ):
            space.return_value.free = 34 << 20
            self.assertEqual(
                device.camera_destination(sample), "timelapse-1672531200000/0001.jpg"
            )
            for extra in [
                {"frame": False},
                {"frame": 121},
                {"series": "../test"},
                {"frame": 0},
            ]:
                with self.assertRaises(ValueError):
                    device.camera_destination({**sample, **extra})
            space.return_value.free = 32 << 20
            with self.assertRaisesRegex(ValueError, "32 MiB"):
                device.camera_destination(sample)

    async def test_readers(self):
        with patch.object(device, "execute", return_value='{"voltage": 1.32}') as run:
            data = await device.expansion(
                dict(kind="adc", mode="read", address=73, channel=2, confirm=True)
            )
            self.assertEqual(data, {"voltage": 1.32})
            run.assert_awaited_once_with(
                "-j", "-s", "0x49", "2", binary="/usr/local/sbin/adc-exp", timeout=14
            )
        with (
            patch.object(
                device, "ports", return_value={"thermometers": ["28-123456789abc"]}
            ),
            patch.object(device, "read", return_value="crc YES\n00 t=-1750"),
        ):
            self.assertEqual(device.temperature("28-123456789abc"), {"celsius": -1.75})
            with self.assertRaises(ValueError):
                device.temperature("unavailable")

    def test_display_and_relay(self):
        self.assertEqual(
            device.expansion_command(
                dict(
                    kind="relay",
                    mode="set",
                    address=39,
                    channel=1,
                    state=1,
                    confirm=True,
                )
            ),
            ["relay-exp", "-j", "-a", "0x27", "1", "1"],
        )
        self.assertEqual(
            device.expansion_command(
                dict(
                    kind="oled",
                    mode="write",
                    row=1,
                    column=2,
                    text="Hello",
                    confirm=True,
                )
            ),
            ["oled-exp", "-j", "--", "cursor", "1,2", "write", "Hello"],
        )
        self.assertEqual(
            device.expansion_command(
                dict(
                    kind="servo", mode="set", channel=14, hz=50, duty=7.5, confirm=True
                )
            ),
            ["pwm-exp", "-j", "-f", "50", "14", "7.5", "0"],
        )

    async def test_invalid_commands_do_not_touch_the_hardware(self):
        with patch.object(device, "execute") as process:
            for fields in [
                dict(kind="relay", address=39, mode="init", confirm=False),
                dict(kind="adc", channel=4, address=72, mode="read"),
                dict(kind="relay", channel=2, address=39, mode="set", state=0),
                dict(kind="servo", channel=1, mode="set", duty=float("nan"), hz=50),
                dict(kind="oled", mode="write", row=0, column=0, text="Á"),
                dict(kind="oled", mode="scroll", direction="down"),
                dict(kind="oled", mode="draw", path="/tmp/photo"),
                dict(kind="power", mode="pulse"),
            ]:
                with self.subTest(fields=fields), self.assertRaises(ValueError):
                    await device.expansion({"confirm": True, **fields})
            process.assert_not_awaited()


class Settings(unittest.IsolatedAsyncioTestCase):
    async def test_explicit_actions(self):
        with (
            patch.object(device, "execute") as run,
            patch.object(device, "system", return_value={"hostname": "demo"}),
            patch.object(device.subprocess, "Popen") as launch,
        ):
            for request in [
                {"mode": "reboot", "hostname": "wrong", "confirm": True},
                {"mode": "reboot", "hostname": "demo"},
                {"mode": "hostname", "value": "host name", "confirm": True},
                {"mode": "timezone", "value": "/etc/hosts", "confirm": True},
                {"mode": "release"},
                {"mode": "clock-sync"},
            ]:
                with self.assertRaises(ValueError):
                    await device.settings(request)
            run.assert_not_awaited()
            launch.assert_not_called()
            result = await device.settings(
                {"mode": "hostname", "value": "demo", "confirm": True}
            )
            run.assert_awaited_once_with(
                "-j",
                "hostname",
                "set",
                "demo",
                binary="/usr/local/sbin/onion",
                timeout=18,
            )
            self.assertEqual(result["hostname"], "demo")

    async def test_clock_query_is_bounded_and_read_only(self):
        with patch.object(device, "execute", return_value='{"available":false}') as run:
            self.assertEqual(
                await device.settings({"mode": "clock"}), {"available": False}
            )
            run.assert_awaited_once_with(
                "-j", "time", "status", binary="/usr/local/sbin/onion", timeout=12
            )

    async def test_sync_requires_confirmation_and_never_repeats_write(self):
        with patch.object(
            device,
            "execute",
            side_effect=[
                ValueError("unavailable"),
                '{"running":true,"synchronized":false}',
            ],
        ) as run:
            state = await device.settings({"mode": "clock-sync", "confirm": True})
            self.assertFalse(state["synchronized"])
            self.assertEqual(
                [c.args[2] for c in run.await_args_list], ["sync", "status"]
            )

    async def test_no_implicit_serial_read(self):
        with patch.object(device, "execute", return_value='{"text":"hello"}') as run:
            for port in ("uart0", "dock", "gps", "ttyS1"):
                with self.assertRaises(ValueError):
                    await device.serial_read({"port": port})
            with self.assertRaises(ValueError):
                await device.serial_read({"port": "uart0", "confirm": True})
            run.assert_not_awaited()
            result = await device.serial_read(
                {"port": "dock", "baud": 115200, "confirm": True}
            )
            self.assertEqual(result["text"], "hello")


class DesktopTests(unittest.TestCase):
    def test_broken_preferences_do_not_lock_the_owner_out(self):
        import tempfile

        with (
            tempfile.TemporaryDirectory() as root,
            patch.object(device, "APP_STATE", Path(root) / "desktop.json"),
        ):
            for contents in [b"{", b"[]", b'{"setup":1}', b'{"setup":true,"removed":[{}]}', b" " * 8193]:
                device.APP_STATE.write_bytes(contents)
                result = device.desktop({})
                self.assertTrue(result["recovery"])
                self.assertIn("settings", result["installed"])
                with self.assertRaisesRegex(ValueError, "Reset"):
                    device.desktop({"mode": "finish", "confirm": True})
                self.assertEqual(device.APP_STATE.read_bytes(), contents)
            with self.assertRaises(ValueError):
                device.desktop({"mode": "restore"})
            fixed = device.desktop({"mode": "restore", "confirm": True})
            self.assertFalse(fixed["recovery"])
            backup = next(Path(root).glob("previous-desktop-*/desktop.json"))
            self.assertEqual(backup.read_bytes(), contents)
            self.assertFalse(device.desktop({})["recovery"])

    def test_offline_catalogue_and_setup(self):
        import tempfile

        with (
            tempfile.TemporaryDirectory() as root,
            patch.object(device, "APP_STATE", Path(root) / "settings" / "desktop.json"),
        ):
            first = device.desktop({})
            self.assertFalse(first["setup"])
            self.assertFalse(device.APP_STATE.exists())
            with self.assertRaises(ValueError):
                device.desktop({"mode": "remove", "app": "settings", "confirm": True})
            with self.assertRaises(ValueError):
                device.desktop({"mode": "remove", "app": "webcam"})
            updated = device.desktop(
                {"mode": "remove", "app": "webcam", "confirm": True}
            )
            self.assertNotIn("webcam", updated["installed"])
            self.assertEqual(device.APP_STATE.stat().st_mode & 0o777, 0o600)
            device.desktop({"mode": "finish", "confirm": True})
            installed = device.desktop(
                {"mode": "install", "app": "webcam", "confirm": True}
            )
            self.assertTrue(installed["setup"])
            self.assertEqual(installed["installed"], first["installed"])
