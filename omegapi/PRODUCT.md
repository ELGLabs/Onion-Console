# OmegaPI Console

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Omega2+ and Omega2S+ owners managing their boards from a phone or a desktop browser, including users with an Arduino Dock 2. Users can reach the board over its own Wi-Fi when the router is offline.

## Product Purpose

Configure the local network, run Debian commands, edit files and work with the board's peripherals. Keep the launcher and application switching familiar to users of Onion firmware v0.3.4.

## Operating Context

The console runs on a 128 MiB Debian 12 MIPS board. All interface assets are local. English and Vietnamese must work on a narrow touch screen, with a keyboard and with a screen reader. Display system values, user files and network names exactly as received. Changing the radio can disconnect the browser. Repeating a write can have a physical effect.

## Compatibility

Use the [Omega2 legacy manual](https://docs.onion.io/omega2-docs/) as the reference for Onion workflows. Show which interfaces are available. Opening an app must not drive a pin or write the external microcontroller. Debian and OpenWrt use different package and firmware formats.
