# firmware

*[Italiano](README.it.md)*

| Folder | Content |
| --- | --- |
| `treadmill/` | Treadmill bridge: an ESP32 next to the treadmill that reads it over Bluetooth. **Status:** first test, it only listens and prints |
| sensor (not started) | Seeed XIAO ESP32-C3 + MPU-6050 for the barbell (ADR 0012): raw samples at 200 Hz over its own BLE service (`docs/ble-protocol.md`), all processing on the phone |

## Treadmill bridge, first test

Shows whether the board sees the treadmill and what the treadmill sends (Bluetooth fitness machine service, FTMS). It never sends a command, so it
cannot start, stop or change anything. You need an ESP32 DevKit (ESP32-WROOM-32) or a XIAO ESP32-C3, and a USB cable that carries data.

### Flash and read from Windows, installing nothing

1. On GitHub open *Actions → Firmware*, the latest green run, and download the artifact `treadmill-firmware`. Extract the zip.
2. Connect the board to the PC. In Chrome or Edge open Espressif's [esptool-js](https://espressif.github.io/esptool-js/), press *Connect* under *Program* and choose the port
   of the board (often "CP210x" or "CH340"). With no port listed, install the [CP210x driver](https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers).
   If it does not connect, hold the *BOOT* button of the board while it tries.
3. Flash address `0x0`, file `liftTracker-treadmill-esp32dev.bin` (or the `xiao-esp32c3` one), then *Program*.
4. When it has finished press *Disconnect*, then under *Console* choose 115200 baud and *Start*, and press the *EN* (reset) button of the board.
5. Close every app connected to the treadmill: most machines accept one connection at a time. Switch the treadmill on within a few metres of the board.
   After `CONNECTED` start the belt from its console: speed, incline and distance appear once a second or so.

### Build it yourself

With [PlatformIO](https://platformio.org/) (PowerShell: `winget install --id astral-sh.uv`, reopen it, then `uv tool install platformio`), in `firmware/treadmill`:

```powershell
pio test -e native                 # rules, on the computer (needs a C++ compiler)
pio run -e esp32dev -t upload      # build and flash
pio device monitor -e esp32dev     # what it prints
```
