# SPDX-License-Identifier: AGPL-3.0-only
"""Validate command arguments without taking ownership of GPIOs."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import device


class DockActions(unittest.TestCase):
    def setUp(self):
        self.board = dict(
            id="arduino-2",
            names={
                "arduino-2": "Arduino Dock 2",
                "expansion": "Expansion Dock",
                "power": "Power Dock",
                "power-2": "Power Dock 2",
            },
            mux={"uart1": "gpio"},
            options={"uart1": ["gpio", "uart"], "pwm1": []},
            pins=[0, 18, 45, 46],
            outputs=[0, 18, 45],
            w1pins=[0, 18, 45],
            channels={},
        )
        state = patch.object(device, "dock_state", return_value=self.board)
        state.start()
        self.addCleanup(state.stop)

    def command(self, kind, mode, **args):
        return device.hardware_command(
            {
                "kind": kind,
                "mode": mode,
                "dock": self.board["id"],
                "confirm": True,
                **args,
            }
        )

    def test_profile_guard(self):
        self.assertEqual(
            self.command("dock", "set", name="power"),
            ["--expect-dock", "arduino-2", "dock", "set", "power", "--confirm"],
        )
        for extra in (
            {"dock": "power"},
            {"confirm": False},
            {"name": "unknown"},
            {"name": None},
        ):
            self.assertRaises(
                ValueError, self.command, "dock", "set", **{"name": "power", **extra}
            )
        self.assertRaises(ValueError, self.command, "dock", "battery")
        self.assertRaises(ValueError, self.command, "dock", "rgb", color="#112233")
        self.board["id"] = "power"
        self.assertEqual(self.command("dock", "battery")[-1], "-l")
        self.board["id"] = "power-2"
        self.assertEqual(self.command("dock", "battery")[-1], "-2")
        self.board["id"] = "expansion"
        self.assertRaises(ValueError, self.command, "arduino", "reset")
        self.assertRaises(ValueError, self.command, "dock", "rgb", color="112233")
        self.assertEqual(self.command("dock", "rgb", color="#112233")[-1], "#112233")

    def test_ownership(self):
        self.assertEqual(self.command("gpio", "get", pin=46)[-1], "46")
        for pin in (19, 46, 44, 38, 12, 11, 6, 7, 8, 9, 10):
            self.assertRaises(ValueError, self.command, "gpio", "set", pin=pin, value=1)
            self.assertRaises(
                ValueError, self.command, "soft-pwm", "set", pin=pin, hz=50, percent=50
            )
            self.assertRaises(ValueError, self.command, "w1", "attach", pin=pin)
        self.assertRaises(
            ValueError, self.command, "gpio", "set", pin=0, value=0, confirm=False
        )
        self.assertRaises(ValueError, self.command, "mux", "pwm1", function="pwm")
        self.assertRaises(
            ValueError, self.command, "pwm", "set", channel=1, hz=1000, percent=10
        )
        self.assertEqual(
            self.command("mux", "uart1", function="uart"),
            ["--expect-dock", "arduino-2", "mux", "set", "uart1", "uart"],
        )
        self.assertEqual(device.hardware()["softPins"], [0, 18, 45])

    def test_avr_needs_matching_dock_and_active_uart(self):
        self.assertRaises(ValueError, self.command, "avr", "read", pin="D2")
        self.board["mux"]["uart1"] = "uart"
        self.assertEqual(
            self.command("avr", "pwm", pin="D11", value=255)[2:],
            ["arduino", "gpio", "pwm", "D11", "255"],
        )
        for pin in ("D0", "D1", "A4", "A5", "D13", "A0"):
            self.assertRaises(ValueError, self.command, "avr", "pwm", pin=pin, value=10)
        self.assertRaises(
            ValueError, self.command, "avr", "read", pin="D3", confirm=False
        )
        self.assertRaises(ValueError, self.command, "avr", "analog", pin="D3")
        self.board["id"] = "power"
        self.assertRaises(ValueError, self.command, "avr", "input", pin="D2")
