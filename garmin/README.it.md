# garmin

L'allenamento in corso su un orologio Garmin, con l'app Android o, su iPhone, con un server: serie, carico, ripetizioni e recupero, un tasto per confermare, battiti salvati con
l'allenamento. Scritta in Monkey C per Connect IQ 3.2 o successivo. Come parla con il telefono è in [`docs/garmin.md`](../docs/garmin.md), il perché in
[ADR 0033](../docs/adr/0033-garmin-watches-through-a-local-address.md) e [ADR 0036](../docs/adr/0036-garmin-watches-with-an-iphone.md) (in inglese). *[English](README.md)*

**Stato:** in prova, potrebbe essere tolta. La logica è provata qui. **Mai provata su un orologio vero.**

## Creare il file (Windows, PowerShell)

Garmin dà i suoi strumenti solo a chi ne accetta la licenza, quindi qui non c'è un file già pronto.

1. Installa Java: `winget install EclipseAdoptium.Temurin.17.JDK`, poi riapri PowerShell.
2. Scarica il [Connect IQ SDK Manager](https://developer.garmin.com/connect-iq/sdk/), estrailo e aprilo, accedi con un account Garmin e accetta la licenza.
   In *SDK* scarica l'ultimo e impostalo come attuale; in *Devices* scarica il modello dell'orologio.
3. In questa cartella: `powershell -ExecutionPolicy Bypass -File .\build.ps1 fenix7s`. Il file è `bin\liftTracker-fenix7s.prg`. Gli altri nomi sono in `manifest.xml`.
   **Il file va solo sul modello esatto per cui è fatto**: per esempio 7S (`fenix7s`) e 7S Pro (`fenix7spro`) ne vogliono due diversi.
4. La prima volta viene creata una chiave di firma in `%USERPROFILE%\.lifttracker`. Tienine una copia: gli aggiornamenti vanno firmati con la stessa. Mai metterla nel repository.

Con `-Simulate` l'app si apre anche nel simulatore di Garmin.

## Installare

Collega l'orologio al PC con il suo cavo. In Esplora file aprilo e copia il file `.prg` in `GARMIN\Apps`. Stacca il cavo.

Per aggiornare, copia il file nuovo sopra quello vecchio.

## Collegare con l'app Android

1. Sul telefono servono Garmin Connect, collegata all'orologio, e liftTracker. Nelle impostazioni di liftTracker, *Orologio*, attiva
   **Usa un orologio Garmin**.
2. Apri liftTracker sull'orologio, dall'elenco di attività e app. Mostra un codice di quattro cifre: controlla che il telefono mostri lo stesso e tocca **Collega**. Una volta sola.

## Collegare con un iPhone

Serve liftTracker con un server che ha un indirizzo che inizia con `https` e che il telefono raggiunge dalla palestra. Una volta sola:

1. Sull'iPhone, in liftTracker apri *Impostazioni, Dispositivi*, tocca **Collega un orologio Garmin** e poi **Copia la riga**.
2. Sull'orologio apri liftTracker e premi START su **Ho un iPhone**. Se non c'è, tieni premuto SU: è nel menu.
3. Sull'iPhone tocca la notifica di Garmin Connect e incolla la riga nella pagina che si apre.

Garmin Connect deve restare aperta, almeno in secondo piano. Con l'iPhone bloccato le serie restano sullo schermo dell'orologio e nel server, ed entrano nell'allenamento
quando riapri liftTracker. Se l'orologio chiede di essere ricollegato, ripeti i tre passi.

## Usarla

Avvia l'allenamento sul telefono, poi apri l'app sull'orologio: da sola non può aprirsi.

| Tasto | Che cosa fa |
| --- | --- |
| START | Quello che dice il pulsante in basso: conferma la serie, "Annulla" per qualche secondo dopo, avvia e ferma una serie a tempo |
| SU, GIÙ | Cambiano il numero nella cornice |
| BACK | Sceglie l'altro numero, carico o ripetizioni. Senza allenamento torna indietro o chiude l'app |
| SU a lungo | Menu: annulla l'ultima serie, collega, chiudi l'app |

Sugli schermi a tocco si può fare lo stesso toccando. Senza telefono le serie restano sull'orologio e partono dopo.

## Prove

Le prove della logica e i disegni delle schermate sono spiegati nel [README in inglese](README.md#test).
