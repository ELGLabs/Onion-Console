# SPDX-License-Identifier: AGPL-3.0-only
"""Host tests use a temporary workspace and never write hardware pins."""

import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import device
import workspace


class WiFiTests(unittest.IsolatedAsyncioTestCase):
    async def test_radio_off_cannot_disconnect_the_web_session(self):
        overview = {
            "ap": {"persistent": True, "results": [{"ssid": "Local"}]},
            "status": {"radioDisabled": True},
        }
        with (
            patch.object(device, "execute", return_value=json.dumps(overview)) as command,
            patch.object(device.subprocess, "Popen") as launch,
            self.assertRaisesRegex(ValueError, "UART"),
        ):
            await device.network({"action": "reload"})
        self.assertEqual(command.await_args.kwargs["req"], {"action": "overview"})
        launch.assert_not_called()

    async def test_pin_or_clear_one_station_radio(self):
        with patch.object(device, "execute", return_value='{"results":[]}') as command:
            for value in ("02:00:00:00:00:01", None):
                edit = {
                    "action": "edit",
                    "role": "station",
                    "ssid": "Home",
                    "bssid": value,
                }
                await device.network(edit)
                self.assertEqual(command.await_args.kwargs["req"], edit)
            command.reset_mock()
            for invalid in ("00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", 3, "", False):
                with self.assertRaises(ValueError):
                    await device.network({**edit, "bssid": invalid})
            with self.assertRaises(ValueError):
                await device.network({**edit, "role": "ap"})
            command.assert_not_awaited()

    async def test_overlapping_requests_share_one_scan(self):
        requests = device.NetworkRequests()
        radio = asyncio.Event()
        data = {"results": [{"ssid": "Router"}]}

        async def simulate(form):
            await radio.wait()
            return data

        with patch.object(device, "network", side_effect=simulate) as cmd:
            scan = {"action": "scan"}
            callers = [asyncio.create_task(requests.perform(scan)) for _ in range(4)]
            await asyncio.sleep(0)
            refresh = asyncio.create_task(requests.perform({"action": "overview"}))
            await asyncio.sleep(0)
            callers[0].cancel()
            with self.assertRaises(asyncio.CancelledError):
                await callers[0]
            with self.assertRaisesRegex(ValueError, "busy"):
                await requests.perform({"action": "reload"})
            self.assertEqual(cmd.await_count, 1)
            radio.set()
            self.assertEqual(await asyncio.gather(*callers[1:]), [data] * 3)
            self.assertEqual(await refresh, data)
            self.assertEqual(await requests.perform(scan), data)
            self.assertEqual(cmd.await_count, 2)
            requests.expires = 0
            await requests.perform(scan)
            self.assertEqual(cmd.await_count, 3)
            await requests.perform({"action": "set"})
            await requests.perform(scan)
            self.assertEqual(cmd.await_count, 5)

    async def test_failed_scan_is_not_cached(self):
        requests = device.NetworkRequests()
        with patch.object(
            device, "network", side_effect=[ValueError("offline"), {"results": []}]
        ) as cmd:
            with self.assertRaisesRegex(ValueError, "offline"):
                await requests.perform({"action": "scan"})
            self.assertEqual(
                await requests.perform({"action": "scan"}), {"results": []}
            )
            self.assertEqual(cmd.await_count, 2)

    async def test_dashboard_uses_one_operation(self):
        overview = {
            "status": {"ap": "Omega-1234"},
            "ap": {"results": [{"ssid": "Omega-1234"}]},
            "saved": {"results": []},
        }
        with patch.object(device, "execute", return_value=json.dumps(overview)) as cmd:
            result = await device.network({"action": "overview"})
            cmd.assert_awaited_once_with(
                "wifi", "manage", req={"action": "overview"}, timeout=38
            )
        self.assertEqual(result, overview)

    async def test_scan_and_driver_feedback(self):
        sample = {"results": [{"ssid": "Café", "signal": -67, "channel": 11}]}
        with patch.object(device, "execute", return_value=json.dumps(sample)) as cmd:
            self.assertEqual(await device.network({"action": "scan"}), sample)
            cmd.assert_awaited_once_with(
                "wifi", "manage", req={"action": "scan"}, timeout=38
            )
        with patch.object(device, "execute", side_effect=ValueError("Wi-Fi is busy.")):
            with self.assertRaisesRegex(ValueError, "busy"):
                await device.network({"action": "scan"})


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        legacy = patch.object(device, "omega_docks", None)
        legacy.start()
        self.addCleanup(legacy.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name) / "work"
        ctx = patch.object(workspace, "ROOT", root)
        ctx.start()
        self.addCleanup(ctx.stop)

    def test_workflow(self):
        workspace.change("apps", "mkdir")
        rev = workspace.put("apps/demo.py", b"print(1)")["revision"]
        self.assertEqual(workspace.get("apps/demo.py", True)["text"], "print(1)")
        workspace.put("apps/demo.py", b"print(2)", rev)
        with self.assertRaises(ValueError):
            workspace.put("apps/demo.py", b"print(3)", rev)
        self.assertEqual(workspace.get("apps/demo.py"), b"print(2)")
        with self.assertRaises(FileExistsError):
            workspace.put("apps/demo.py", b"")
        workspace.change("apps/demo.py", "rename", "main.py")
        self.assertEqual(workspace.listing("apps")["files"][0]["name"], "main.py")
        workspace.change("apps/main.py", "delete")
        workspace.change("apps", "delete")
        self.assertEqual(workspace.listing("")["files"], [])

    def test_reject_non_regular_and_linked_files(self):
        workspace.put("original", b"example")
        (workspace.ROOT / "sym").symlink_to("original")
        os.link(workspace.ROOT / "original", workspace.ROOT / "link")
        self.assertEqual(workspace.listing("")["files"], [])
        for name in ("sym", "link", "original"):
            with self.assertRaises((ValueError, OSError)):
                workspace.get(name)
        for path in ("a//b", ".config", "a/../b", "/root", "file\n", "a\\b"):
            with self.assertRaises(ValueError):
                workspace.parts(path)

    def test_limits(self):
        with self.assertRaises(ValueError):
            workspace.put("huge", b"x" * (1 + workspace.MAX_FILE))
        workspace.put("data", b"a\x00b")
        with self.assertRaises(ValueError):
            workspace.get("data", True)
        self.assertEqual(workspace.get("data"), b"a\x00b")

    def test_wire_selection(self):
        for pin in (19, 38, 44, 18, 20, 21, False):
            with self.assertRaises(ValueError):
                device.hardware_command(
                    dict(kind="w1", mode="attach", pin=pin, confirm=True)
                )
        with self.assertRaises(ValueError):
            device.hardware_command(dict(kind="w1", mode="attach", pin=14))
        with patch.object(device, "read", return_value="14"):
            self.assertNotIn(14, device.available_pins({}))
        self.assertEqual(
            device.hardware_command(dict(kind="w1", mode="off", confirm=True)),
            ["w1", "off"],
        )

    def test_software_pwm(self):
        form = dict(
            kind="soft-pwm", mode="set", pin=14, hz=50, percent=10, confirm=True
        )
        self.assertEqual(device.hardware_command(form), ["soft-pwm", "14", "50", "10"])
        for invalid in (
            dict(pin=19),
            dict(pin=18),
            dict(hz=0),
            dict(hz=1001),
            dict(hz=200, percent=1),
            dict(confirm=False),
        ):
            with self.assertRaises(ValueError):
                device.hardware_command({**form, **invalid})

    def test_shared_pins_and_led(self):
        with patch.object(
            device, "pin_modes", return_value={"pwm0": "gpio", "uart2": "uart"}
        ):
            self.assertIn(18, device.hardware()["pins"])
            self.assertNotIn(20, device.hardware()["pins"])
            self.assertEqual(
                device.hardware_command(dict(kind="gpio", pin=18, mode="get")),
                ["gpio", "get", "18"],
            )
        self.assertEqual(
            device.hardware_command(dict(kind="led", mode="timer", on=75, off=120)),
            ["led", "timer", "--on-ms", "75", "--off-ms", "120"],
        )
        for data in (
            dict(mode="timer", on=0),
            dict(mode="timer", off=False),
            dict(mode="morse", message="!" * 3),
            dict(mode="morse", message=" " * 4),
        ):
            with self.assertRaises(ValueError):
                device.hardware_command(dict(kind="led", **data))

    @patch.object(device, "pin_modes", return_value={"pwm0": "pwm", "uart2": "uart"})
    def test_pins_and_dock(self, _modes):
        self.assertEqual(
            device.hardware_command(dict(kind="gpio", pin=14, mode="get")),
            ["gpio", "get", "14"],
        )
        for pin in (19, 38, 15, False, 18, 20, 21, ["14"], "14"):
            with self.assertRaises(ValueError):
                device.hardware_command(dict(kind="gpio", mode="set", pin=pin, value=1))
        for mode in ("reset", "signature", "flash"):
            with self.assertRaises(ValueError):
                device.hardware_command(dict(kind="arduino", mode=mode))
        with self.assertRaises(ValueError):
            device.hardware_command(dict(kind="arduino", mode="flash", confirm=True))
        self.assertEqual(
            device.hardware_command(
                dict(kind="arduino", mode="signature", confirm=True)
            ),
            ["arduino", "signature"],
        )


class SystemTests(unittest.TestCase):
    def test_usb_mounts_only_from_managed_data_paths(self):
        with (
            tempfile.TemporaryDirectory() as temp,
            patch.object(device, "USB_STATE", Path(temp)),
        ):
            rows = """/dev/sda1 / ext4 rw 0 0
/dev/sdb1 /mnt/sdb1 ext4 ro,nodev,noexec 0 0
/dev/sdc1 /mnt/sdc1 vfat rw,nodev,noexec 0 0
/dev/sdd1 /mnt/sdd1 exfat rw 0 0
/dev/sde1 /mnt/unrelated ext4 rw 0 0
/dev/mmcblk0p1 /mnt/mmcblk0p1 ext4 ro 0 0"""
            for name in ("sda1", "sdb1", "sdc1", "sde1", "mmcblk0p1"):
                (Path(temp) / name).touch()
            self.assertEqual(
                device.local_storage(rows),
                [
                    {"path": "/mnt/sdb1", "kind": "ext4", "readonly": True},
                    {"path": "/mnt/sdc1", "kind": "vfat", "readonly": False},
                ],
            )

    def test_only_public_wired_status_fields_are_returned(self):
        sample = json.dumps({"mode": "client", "before": "old", "after": "new"})
        with patch.object(device, "read", side_effect=[sample, "bridge", "1"]):
            self.assertEqual(
                device.ethernet_status(),
                {"mode": "client", "saved": "bridge", "carrier": True},
            )
        with patch.object(device, "read", side_effect=["[", "unknown", ""]):
            self.assertEqual(
                device.ethernet_status(),
                {"mode": "off", "saved": "off", "carrier": False},
            )


if __name__ == "__main__":
    unittest.main()
