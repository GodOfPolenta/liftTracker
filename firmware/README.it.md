# firmware

*[English](README.md)*

| Cartella | Contenuto |
| --- | --- |
| `treadmill/` | Ponte per il tapis roulant: un ESP32 vicino al tapis che lo legge via Bluetooth. **Stato:** prima prova, ascolta soltanto e scrive quello che riceve |
| sensore (non iniziato) | Seeed XIAO ESP32-C3 + MPU-6050 per il bilanciere (ADR 0012) |

## Ponte per il tapis roulant, prima prova

Mostra se la scheda vede il tapis e che cosa il tapis trasmette (servizio Bluetooth per macchine fitness, FTMS). Non manda mai comandi, quindi non può
avviare, fermare o cambiare niente. Servono un ESP32 DevKit (ESP32-WROOM-32) o uno XIAO ESP32-C3 e un cavo USB che trasporti anche i dati.

### Caricare e leggere da Windows, senza installare niente

1. Su GitHub apri *Actions → Firmware*, l'ultima esecuzione verde, e scarica `treadmill-firmware`. Estrai lo zip.
2. Collega la scheda al PC. Con Chrome o Edge apri [esptool-js](https://espressif.github.io/esptool-js/) di Espressif, premi *Connect* sotto *Program* e scegli
   la porta della scheda (spesso "CP210x" o "CH340"). Se non compare nessuna porta installa il
   [driver CP210x](https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers). Se non si collega, tieni premuto il pulsante *BOOT* della scheda mentre prova.
3. Flash address `0x0`, file `liftTracker-treadmill-esp32dev.bin` (oppure quello `xiao-esp32c3`), poi *Program*.
4. Alla fine premi *Disconnect*, poi sotto *Console* scegli 115200 baud e *Start*, e premi il pulsante *EN* (reset) della scheda.
5. Chiudi tutte le app collegate al tapis: di solito accetta un collegamento alla volta. Accendi il tapis a pochi metri dalla scheda.
   Dopo `CONNECTED` avvia il nastro dalla sua console: velocità, pendenza e distanza compaiono circa una volta al secondo.

Per compilarlo da soli vedi la [versione inglese](README.md#build-it-yourself).
