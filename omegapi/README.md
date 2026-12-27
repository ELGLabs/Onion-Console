# OmegaPI Console

An offline port of Onion Console for Debian 12 on the Omega2+ and Omega2S+.
The launcher uses the original application manifests and lightweight SVG icons.
Choose **VI** or **EN** in the header to switch languages. The server uses PAM, HTTPS and the separate
`omega` command. The original Polymer and OpenWrt RPC services are not run.

## Open the console

Connect to the board's own Wi-Fi. Set a private root password over SSH or
UART before signing in. Run `omega-web fingerprint` and compare the SHA-256
fingerprint with the certificate shown by the browser for
**https://192.168.3.1/**. The certificate is generated locally on first use.
The HTTP entry point redirects to HTTPS.

- The launcher keeps open apps in the side dock. Use **Manage apps** to
  choose which local tools appear on Home.
- Terminal runs Debian's `/bin/login` in a PTY. Sign in again, then use
  `exit` before closing. Connections close when the web session ends.
- Files & Editor works inside `/root/OmegaPI`. Open up to eight UTF-8 files of 256 KiB each. Split the editor into two
  panes or return to the file list without losing drafts. Upload and download support up to 1 MiB per file. Use SFTP
  for larger transfers. Hidden entries, links and device nodes are excluded.
- **Wi-Fi → Scan networks** lists nearby networks on channels 1–11.
  The Omega keeps its local access point up during the scan. Saving a
  network requires a Persistent card. Select **Choose**, enter the
  router passphrase and tap **Save network**. Select **Apply changes**
  to restart Wi-Fi. Rejoin the Omega after the restart. **Internet
  sharing** shows whether it has enabled IPv4 forwarding through the
  router. Actual connectivity depends on the router and the radio link.
- GPIO, PWM, LED and Arduino Dock actions call OmegaPI's hardware commands.
  Check your circuit before driving pins. The Dock reset and signature
  commands interrupt the current sketch. The web controls do not flash it.

On Android, stay connected to the Omega even if the phone reports no
Internet. Open the address above in Chrome. If the connection drops,
use **Retry connection**. The console retries reads automatically.
Check whether a save or hardware change took effect before repeating it.

## Build

From this directory, run `npm ci --ignore-scripts` and `npm run build`.
The build requires Python 3.11 and Node with npm. The board runs Python
without Node. OmegaPI integrates `dist/` with `python3-tornado`,
`python3-ptyprocess`, `python3-pampy`, `python3-six` and OpenSSL.
See [OmegaPI](https://github.com/ELGLabs/OmegaPI) for the full image.

The **Source** link gives the corresponding console sources, build scripts,
Onion manifests, dependency lock and license. The original app
names and icons come from [OnionIoT/Onion-Console](https://github.com/OnionIoT/Onion-Console)
under the repository's [AGPLv3](../LICENSE). The Debian port was modified
by ELGLabs in December 2026. The bundled xterm.js and Fit addon retain
their MIT notices. This is an independent port.


## Offline assets

The dashboard uses an original sunset illustration bundled as a WebP. Manrope and Baloo 2 are distributed under the SIL Open Font License. Their copyright notices and licenses are included in `ui/assets/`. Interface text, icons, Vietnamese glyphs, fonts and scripts load directly from the Omega. The build precompresses text so the MIPS CPU only reads the requested representation. The terminal emulator loads when Terminal opens.


CodeMirror 5 loads locally when a code file is opened or highlighting is requested. The build includes 40 language modes and the CodeMirror MIT license. Text files remain editable if an optional mode fails to load.

## Browser checks

Build the console first. In a Python 3.11 virtual environment, run the following on a development computer with OpenSSL and Chromium.

```sh
python -m pip install playwright tornado ptyprocess
python -m playwright install chromium
python tests/browser.py
```

The test uses a temporary loopback HTTPS server, a simulated board, throwaway files and an echo terminal. It exercises all 20 apps in Vietnamese, an English desktop and touch layout, network failures, file saves, the app manager and peripheral controls. It checks the 128 KiB initial resource budget, launcher overlap at 320–1440 px, terminal input bytes for Android keyboards and a landscape viewport as short as 64 px. Set `CHROMIUM` to an installed Chrome executable or `OMEGA_SCREENSHOTS` to an output directory. The test never needs a board password.

Also test on an Android device or emulator. Chrome device emulation alone cannot reproduce every keyboard and compositor issue.

1. Choose **VI**, focus the password, sign in and scroll the app list in both orientations. Each label should appear only under its own icon.
2. In **Terminal**, type a short line, delete two characters and press Enter. With the keyboard visible in landscape, the prompt should still fit. Hide the keyboard to restore the controls.
3. In **Files & Editor**, create a Python file and enter several lines quickly. Save it, close the file and reopen it. Check the lines and syntax colours.
