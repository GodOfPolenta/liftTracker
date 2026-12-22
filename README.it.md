# liftTracker

*[Read in English](README.md)*

liftTracker è un'app Android open source e installabile in self-hosting per registrare
gli allenamenti di forza. Gli allenamenti si registrano a mano, come in qualsiasi altro
logger da palestra. In più, se vuoi, dei piccoli sensori ESP32 + IMU fissati al bilanciere
o ai manubri misurano velocità e qualità di ogni ripetizione, contano le ripetizioni e
riconoscono da soli inizio e fine di ogni serie.

> **Stato: sviluppo iniziale (fase 0).** Non c'è ancora niente di utilizzabile. Per ora il
> repository contiene lo scheletro del progetto, le decisioni architetturali e la CI.
> L'avanzamento è in [`docs/backlog.md`](docs/backlog.md).

## Cosa farà

| Funzione | Fase |
| --- | --- |
| Logger manuale: catalogo esercizi, routine e cartelle, allenamento live con timer di recupero, storico e grafici, backup ed export | 0–1 |
| Inventario dell'attrezzatura per utente (dischi, incrementi, pacchi pesi, stazioni) | 0–1 |
| Sensori ESP32 + IMU opzionali: conteggio ripetizioni, metriche di velocità (VBT), rilevamento automatico delle serie, uno o due sensori | 0–2 |
| "Giochino" opzionale in tempo reale (banda bersaglio di tempo/velocità) | 3 |
| Backend in self-hosting con sincronizzazione offline-first, dashboard web e server MCP per far leggere i dati e proporre schede a un coach AI | 4 |
| Tapis roulant via Bluetooth FTMS, frequenza cardiaca da fascia BLE o Wear OS | 5 |

I sensori sono **opzionali**: l'app si usa completamente anche solo con la registrazione manuale.

## Struttura del repository

| Cartella | Contenuto |
| --- | --- |
| [`android/`](android/) | App Kotlin + Jetpack Compose (`:core` Kotlin puro, `:app` telefono/tablet, poi `:wear`) |
| [`firmware/`](firmware/) | Firmware PlatformIO per il sensore ESP32 + MPU-6050 |
| [`hardware/`](hardware/) | Cablaggio, distinta materiali, case parametrico stampabile in 3D (build123d) |
| [`tools/`](tools/) | Algoritmo di riferimento in Python, analisi dei dump dei sensori, golden test |
| [`backend/`](backend/) | Backend FastAPI: il punto unico per tutti i dati, e il server MCP per un coach AI |
| [`web/`](web/) | Il diario di allenamento come web app installabile, servita dal backend (Android, iPhone, PC) |
| [`deploy/`](deploy/) | Docker Compose e guide per il self-hosting |
| [`docs/`](docs/) | Contratti tra componenti, decisioni architetturali (ADR), guide utente |

## Self-hosting

Ogni release conterrà un APK Android firmato (installabile e aggiornabile con
[Obtainium](https://github.com/ImranR98/Obtainium)), il firmware del sensore, i file
STL/3MF del case e un'immagine Docker del backend su GHCR. La configurazione avviene solo
tramite variabili d'ambiente; vedi [`.env.example`](.env.example).

## Dati e media degli esercizi

Il catalogo incluso viene da
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (pubblico dominio).
Le animazioni di terze parti **non** sono mai incluse nel repository né nelle immagini
Docker; un passo opzionale dell'installazione può scaricarle sulla tua istanza per uso
personale, secondo i termini del proprietario.

## Contribuire

Leggi [`CLAUDE.md`](CLAUDE.md) per le convenzioni e [`docs/adr/`](docs/adr/) per le
decisioni prese finora. La documentazione tecnica è in inglese.

## Licenza

| Cosa | Licenza |
| --- | --- |
| Software (app, firmware, tools, backend) e documentazione | [GNU AGPL v3.0 o successive](LICENSE) |
| File di progetto hardware in [`hardware/`](hardware/) (case, cablaggio) | [CERN-OHL-S v2](hardware/LICENSE) |
| Dati degli esercizi da `free-exercise-db` | Pubblico dominio (Unlicense), invariati |
| Disegni degli esercizi in [`web/public/exercise-art/`](web/public/exercise-art/) | [CC BY-SA 4.0](web/public/exercise-art/LICENSE-ARTWORK.md), Open Exercise Art / Alex Mollard, invariati |

In breve: puoi usare, studiare, modificare e installare liftTracker liberamente. Se lo
distribuisci, o fai usare ad altri una versione modificata tramite rete, devi condividere
il codice sorgente con la stessa licenza. Vedi [ADR 0010](docs/adr/0010-licensing.md).
