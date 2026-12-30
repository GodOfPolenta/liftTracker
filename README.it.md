# liftTracker

*[Read in English](README.md)*

liftTracker è un'app open source per preparare e registrare gli allenamenti: pesi, corpo libero e cardio. Funziona nel
browser di qualsiasi telefono o computer, e come app su Android. Sei tu a scegliere dove stanno i dati: solo sul
telefono oppure su un tuo server.

È un progetto senza scopo di lucro. Non si vende niente, non ci sono pubblicità né funzioni a pagamento, e il progetto non raccoglie
i tuoi dati.

**[Prova la demo](https://polentalabs.github.io/liftTracker/)** (dati inventati, niente da installare) ·
**[Inizia a usarla](https://polentalabs.github.io/liftTracker/app/)** (senza account, i dati restano sul tuo dispositivo) ·
**[Per iniziare](docs/getting-started.it.md)** (con un tuo server, passo per passo)

| Il prossimo allenamento | Quello che hai fatto | Come sta andando |
| --- | --- | --- |
| ![Pagina iniziale con la prossima scheda e i muscoli che allena](docs/images/home.it.webp) | ![Storico con i muscoli allenati nella settimana](docs/images/history.it.webp) | ![Progressi con il calendario dell'anno e le serie per settimana](docs/images/progress.it.webp) |

## Obiettivi

- **Registrare una serie richiede pochi secondi**, anche senza rete, e l'app non ti distrae mentre ti alleni.
- **I dati sono tuoi.** Puoi esportarli quando vuoi e spostarli tra telefono e server.
- **Si adatta alla tua attrezzatura**, in palestra o a casa: carichi, esercizi e animazioni seguono quello che hai.
- **Tutto è facoltativo.** Orologio, tapis roulant, dati sulla salute e assistente AI aggiungono qualcosa per chi li vuole.
  Registrare a mano basta sempre.
- **Resta aperta.** Chiunque può usarla, studiarla, modificarla e condividere il risultato.

## Cosa fa oggi

- **Allenamenti**: schede, allenamento in corso con il timer dei recuperi, superserie, serie a tempo, riscaldamento e
  dischi da caricare.
- **Esercizi**: circa 900 da un catalogo pubblico, più i tuoi. I più comuni hanno un'animazione.
- **Progressi**: record, volume, muscoli allenati, livello di forza stimato, calendario dell'anno.
- **Cardio**: tapis roulant, cyclette, ellittiche, vogatori e simulatori di scale
  [collegati via Bluetooth](docs/cardio-machines.md) (in inglese), dalle app per telefono. A parte il
  tapis roulant, gli altri attrezzi sono ancora da provare in una vera palestra.
- **Orologi**: lasci da parte il telefono e confermi le serie dal polso, con il recupero e i battiti sempre in vista. Con Wear OS
  è già provato in allenamento. Iniziare e terminare l'allenamento dall'orologio, anche senza telefono, è una novità in prova,
  come le app per Apple Watch e [Garmin](docs/garmin.md) (in inglese).
- **Insieme**: su un server, amici che vedono gli allenamenti l'uno dell'altro e un coach che segue altre persone.
- **Assistente AI**, se lo vuoi: legge i tuoi allenamenti e propone schede, che tu approvi o rifiuti. Leggi
  [come funziona](docs/assistant.md) e [come collegare il tuo](docs/mcp.md) (in inglese).
- **Automazioni di casa**: eventi per la tua casa intelligente, per esempio per
  [accendere la presa del tapis roulant](docs/automations.md) (in inglese).

L'app è in italiano e in inglese, in kg o in libbre.

**A che punto è?** È giovane e cambia spesso. C'è chi la usa per allenarsi, ma finora in poche palestre, e molte
combinazioni di orologi e attrezzi non sono mai state provate. La [roadmap](docs/backlog.md) (in inglese)
indica che cosa funziona e che cosa è in prova.

## Le animazioni

| Hip thrust | Trazioni | Chest press alla macchina |
| --- | --- | --- |
| ![Hip thrust](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d-woman/hip-thrust-front.webp) | ![Trazioni](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d/pull-up-back.webp) | ![Chest press alla macchina](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d/machine-chest-press-front.webp) |

La maggior parte delle animazioni gratuite di esercizi non si può ridistribuire, quindi il progetto fa le proprie. Mostrano il
movimento da davanti e da dietro, con i muscoli al lavoro colorati, eseguito da un uomo o da una donna. La tecnica di
ognuna viene controllata prima di aggiungerla.

Hanno un repository a parte, [exercise-animations](https://github.com/PolentaLabs/exercise-animations), insieme agli
script che le creano, così anche altri progetti possono usarle.

**La tua attrezzatura è diversa?** Sul tuo server puoi sostituire una singola animazione con una della tua macchina, senza
toccare il codice: [Animations for your own gym](backend/animations/README.md#animations-for-your-own-gym) (in inglese).
Puoi anche [chiedere l'animazione che manca](https://github.com/PolentaLabs/exercise-animations/issues/new?template=animation_request.yml),
per un esercizio o una macchina.

## Adattala a te

1. **Descrivi la tua palestra** nelle impostazioni: bilancieri, dischi, manubri e macchine. L'app calcola così carichi che
   puoi davvero comporre, e un assistente tiene conto della tua attrezzatura.
2. **Aggiungi i tuoi esercizi** quando il catalogo non li ha, direttamente dalla ricerca.
3. **Tralascia il resto.** Non serve collegare o attivare altro.

Come esempio, [questa è la palestra in casa da cui è nato il progetto](docs/example-home-gym.it.md), con l'uso di ogni
attrezzo nell'app.

## Installazione

| Dove | Come |
| --- | --- |
| Qualsiasi telefono o computer, senza server | Apri l'[app](https://polentalabs.github.io/liftTracker/app/) e aggiungila alla schermata Home |
| Android, anche con un server | L'APK firmato dalle [release](https://github.com/PolentaLabs/liftTracker/releases), aggiornato con [Obtainium](https://github.com/ImranR98/Obtainium) |
| iPhone e Apple Watch | Per ora l'app nel browser; quella nativa è in prova, vedi [`ios/`](ios/) |
| Un tuo server | Docker su un NAS, un piccolo server o un PC Windows: [per iniziare](docs/getting-started.it.md) |

Che cosa conservano le app e chi lo vede: [privacy](docs/privacy.it.md).

## Struttura del repository

| Cartella | Contenuto |
| --- | --- |
| [`web/`](web/) | L'app vera e propria, in TypeScript e React |
| [`backend/`](backend/) | Il server, in Python con FastAPI, e il server MCP per gli assistenti AI |
| [`android/`](android/) | Le app per Android e Wear OS, in Kotlin |
| [`ios/`](ios/) | Le app per iPhone e Apple Watch, in Swift |
| [`garmin/`](garmin/) | L'app per gli orologi Garmin, in Monkey C, in prova |
| [`docs/`](docs/) | Guide, contratti tra le parti, decisioni prese |
| [`firmware/`](firmware/), [`hardware/`](hardware/), [`tools/`](tools/) | Un esperimento, in pausa: piccoli sensori per il bilanciere, la loro custodia e l'analisi dei dati |

## Contribuire

Idee, problemi e richieste sono benvenuti nelle [issue](https://github.com/PolentaLabs/liftTracker/issues/new/choose).
Il codice è scritto con agenti AI e controllato da una persona, che lo prova anche in palestra. Prima di modificarlo leggi
[`CLAUDE.md`](CLAUDE.md), che contiene le convenzioni per agenti e persone, e [`docs/adr/`](docs/adr/) per le decisioni
prese finora (in inglese).

## Dati e media degli esercizi

Il catalogo incluso viene da
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (pubblico dominio).
Le animazioni degli esercizi sono del progetto e hanno un repository separato,
[exercise-animations](https://github.com/PolentaLabs/exercise-animations), con gli script che le
producono e la stessa licenza: puoi modificarle e condividerle. Le animazioni di terze parti **non** sono mai incluse nel repository né nelle immagini
Docker.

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
