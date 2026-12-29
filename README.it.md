# liftTracker

*[Read in English](README.md)*

liftTracker è un'app Android open source e installabile in self-hosting per registrare
gli allenamenti di forza. Gli allenamenti si registrano a mano, come in qualsiasi altro
logger da palestra. In più, se vuoi, dei piccoli sensori ESP32 + IMU fissati al bilanciere
o ai manubri misurano velocità e qualità di ogni ripetizione, contano le ripetizioni e
riconoscono da soli inizio e fine di ogni serie.

**[Prova la demo](https://polentalabs.github.io/liftTracker/)** (dati inventati, niente da installare) ·
**[Usala senza server](https://polentalabs.github.io/liftTracker/app/)** (i dati restano sul tuo dispositivo) ·
**[Per iniziare](docs/getting-started.it.md)** (da zero al primo allenamento)

> **Stato: sviluppo iniziale.** Il diario web, il backend e l'app Android si possono
> installare e sono in prova in una home gym; i sensori ESP32 non esistono ancora.
> L'avanzamento è in [`docs/backlog.md`](docs/backlog.md).

## Nato per una home gym, aperto alla tua

liftTracker è pensato per la home gym di chi lo mantiene, ed è condiviso perché qualcun
altro potrebbe volere la stessa cosa per la propria. È un progetto personale e senza scopo
di lucro: non si vende niente, non ci sono pubblicità, versioni a pagamento o aziende
dietro. È tutto aperto: prendilo, modificalo e fanne la tua versione, attorno alla tua
attrezzatura.

La palestra attorno a cui è costruito ha:

- un power rack con fermi di sicurezza, sbarra per trazioni e jammer arms (due bracci a leva indipendenti);
- una lat machine caricata a dischi, con carrucola alta e bassa;
- una panca regolabile con leg extension / leg curl e panca Scott;
- una panca per hyperextension, una stazione per dip, anelli, elastici e cintura per zavorra;
- un bilanciere olimpico, un bilanciere EZ, una landmine e manubri caricabili;
- un tapis roulant con Bluetooth (FTMS) e un vogatore.

Non serve avere proprio queste cose. Per farlo diventare tuo:

1. **Descrivi la tua palestra.** Inserisci bilancieri, dischi, manubri e macchine nella web
   app: i carichi calcolati, e le schede proposte da un assistente AI, seguono quello che hai.
2. **Usa i tuoi esercizi.** Aggiungi esercizi personalizzati accanto a quelli del catalogo,
   con la [REST API](docs/api.md) (in inglese).
3. **Adatta le animazioni.** Quelle incluse mostrano l'attrezzatura qui sopra. Se la tua
   macchina ha un'altra forma, sostituisci solo quella: vedi
   [Animations for your own gym](backend/animations/README.md#animations-for-your-own-gym) (in inglese).
   Puoi anche [aprire una issue](https://github.com/PolentaLabs/liftTracker/issues/new/choose)
   per chiedere un altro esercizio o un altro attrezzo: potrebbe essere aggiunto.
4. **Lascia fuori quello che non hai.** Sensori, orologio e tapis roulant sono opzionali.

## Cosa farà

| Funzione | Fase |
| --- | --- |
| Logger manuale: catalogo esercizi, routine e cartelle, allenamento live con timer di recupero, storico e grafici, backup ed export | 0–1 |
| Inventario dell'attrezzatura per utente (dischi, incrementi, pacchi pesi, stazioni) | 0–1 |
| Sensori ESP32 + IMU opzionali: conteggio ripetizioni, metriche di velocità (VBT), rilevamento automatico delle serie, uno o due sensori | 0–2 |
| "Giochino" opzionale in tempo reale (banda bersaglio di tempo/velocità) | 3 |
| Backend in self-hosting con sincronizzazione offline-first, dashboard web e server MCP per far leggere i dati e proporre schede a un coach AI | 4 |
| Tapis roulant, cyclette, ellittica, vogatore e stepper [via Bluetooth](docs/cardio-machines.md) (FTMS, sensori da bici), frequenza cardiaca da fascia BLE o Wear OS | 5 |
| Eventi per le automazioni di casa (allenamento iniziato, tapis roulant in uso, nastro fermo), con un [esempio di presa intelligente](docs/automations.md) | 5 |

I sensori sono **opzionali**: l'app si usa completamente anche solo con la registrazione manuale.

## Struttura del repository

| Cartella | Contenuto |
| --- | --- |
| [`android/`](android/) | App Kotlin + Jetpack Compose (`:core` Kotlin puro, `:app` telefono/tablet, poi `:wear`) |
| [`ios/`](ios/) | App Swift + SwiftUI per iPhone e Apple Watch, da installare con TestFlight o con un Apple Account gratuito |
| [`garmin/`](garmin/) | App in Monkey C per orologi Garmin, con l'app Android o, su iPhone, con un server; in prova |
| [`firmware/`](firmware/) | Firmware PlatformIO per il sensore ESP32 + MPU-6050 |
| [`hardware/`](hardware/) | Cablaggio, distinta materiali, case parametrico stampabile in 3D (build123d) |
| [`tools/`](tools/) | Algoritmo di riferimento in Python, analisi dei dump dei sensori, golden test |
| [`backend/`](backend/) | Backend FastAPI: il punto unico per tutti i dati, e il server MCP per un coach AI |
| [`web/`](web/) | Il diario di allenamento come web app installabile, servita dal backend (Android, iPhone, PC) |
| [`deploy/`](deploy/) | Docker Compose e guide per il self-hosting |
| [`docs/`](docs/) | Contratti tra componenti, decisioni architetturali (ADR), guide utente |

## Self-hosting

Parti da zero? [Per iniziare](docs/getting-started.it.md) spiega ogni passo, su un PC Windows o su un NAS.

Ogni release conterrà un APK Android firmato (installabile e aggiornabile con
[Obtainium](https://github.com/ImranR98/Obtainium)), il firmware del sensore, i file
STL/3MF del case e un'immagine Docker del backend su GHCR. La configurazione avviene solo
tramite variabili d'ambiente; vedi [`.env.example`](.env.example).

## Dati e media degli esercizi

Il catalogo incluso viene da
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (pubblico dominio).
Le animazioni degli esercizi sono del progetto e hanno un repository tutto loro,
[exercise-animations](https://github.com/PolentaLabs/exercise-animations), con gli script che le
producono e la stessa licenza: puoi modificarle e condividerle. Le animazioni di terze parti **non** sono mai incluse nel repository né nelle immagini
Docker; un passo opzionale dell'installazione può scaricarle sulla tua istanza per uso
personale, secondo i termini del proprietario.

## Contribuire

Leggi [`CLAUDE.md`](CLAUDE.md) per le convenzioni e [`docs/adr/`](docs/adr/) per le
decisioni prese finora. La documentazione tecnica è in inglese.

## Licenza

| Cosa | Licenza |
| --- | --- |
| Software (app, firmware, tools, backend) e documentazione | [GNU AGPL v3.0 o successive](LICENSE) |
| Animazioni degli esercizi ([exercise-animations](https://github.com/PolentaLabs/exercise-animations)) | [GNU AGPL v3.0 o successive](LICENSE), del progetto |
| Icone degli esercizi in [`web/public/exercise-icons/`](web/public/exercise-icons/) | [GNU AGPL v3.0 o successive](LICENSE), del progetto |
| Icona dell'app (`web/public/app-icon-*.png`, `ic_launcher_*` in `android/`), fatta da [`tools/app-icon/`](tools/app-icon/) | [GNU AGPL v3.0 o successive](LICENSE), del progetto |
| File di progetto hardware in [`hardware/`](hardware/) (case, cablaggio) | [CERN-OHL-S v2](hardware/LICENSE) |
| Dati degli esercizi da `free-exercise-db`, più alcuni esercizi nostri | Pubblico dominio (Unlicense) |
| Livelli di forza in [`web/src/lib/level.ts`](web/src/lib/level.ts), tabella per sesso e peso corporeo, riordinata | [GymStreak Training Data Study 2026](https://www.gymstreak.com/research/strength-standards), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Carattere Barlow in [`web/src/assets/fonts/`](web/src/assets/fonts/) e `res/font` in `android/` | [SIL Open Font License 1.1](web/src/assets/fonts/barlow-OFL.txt), The Barlow Project Authors, disegni invariati |

In breve: puoi usare, studiare, modificare e installare liftTracker liberamente. Se lo
distribuisci, o fai usare ad altri una versione modificata tramite rete, devi condividere
il codice sorgente con la stessa licenza. Il progetto è senza scopo di lucro; la licenza
non vieta ad altri di chiedere soldi, ma impedisce di chiudere il codice. Vedi [ADR 0010](docs/adr/0010-licensing.md).
