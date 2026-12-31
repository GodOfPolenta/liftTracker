# Privacy

*[English](privacy.md)* · In vigore dal 30 dicembre 2026

Questa pagina riguarda le app di liftTracker: telefono, orologio e pagina web. Lo sviluppatore è quello indicato nella pagina dell'app nello store.
Il codice è [pubblico](https://github.com/PolentaLabs/liftTracker), quindi tutto quello che c'è scritto qui si può controllare.

**In breve:** i tuoi dati restano sul tuo dispositivo o sul server che scegli tu. Lo sviluppatore non li riceve attraverso l'app. Niente
pubblicità, niente statistiche d'uso, niente venduto.

## Che cosa conserva l'app

- Quello che scrivi: allenamenti, schede, palestra, esercizi, peso corporeo, note, un nome se vuoi.
- Quello che colleghi: battito e movimento del polso dall'orologio, sessioni di tapis roulant e altri attrezzi cardio.
- **I dati di salute del telefono, solo se lo permetti.** Su Android l'app legge da Connessione Salute: peso, massa grassa,
  battito, battito a riposo, variabilità del battito, VO₂ max, passi, sonno, attività, distanza, dislivello e velocità. Non vi
  scrive nulla e non legge i percorsi delle attività. Su iPhone valgono le stesse regole per Salute di Apple,
  da cui l'app legge anche altezza, massa magra ed energia, e dove viene salvato un allenamento fatto con l'Apple Watch.

Servono solo a mostrarti il tuo allenamento, a registrarlo e a tenere il battito su un attrezzo quando lo chiedi.

## Dove sono i dati

- **Senza server** resta tutto sul tuo dispositivo.
- **Con un server** l'app manda i tuoi dati al server che hai collegato, quelli di salute solo se l'hai permesso. Li conserva chi gestisce quel
  server, ed è a lui o lei che puoi chiederne conto. Se il server che usi è gestito dallo sviluppatore, è lo sviluppatore a conservarli per te.
  Decidi tu quali persone di quel server vedono i tuoi allenamenti.
- Il collegamento è cifrato quando l'indirizzo del server comincia con `https`. Un indirizzo con `http` è pensato solo per la rete di casa.

## Quando qualcosa va ad altri

- **Animazioni.** Senza server l'app le scarica da GitHub, che vede il tuo indirizzo di rete, come per qualsiasi pagina web.
  Un server le scarica una volta per tutti, e GitHub vede l'indirizzo del server.
- **L'assistente,** dove un server lo offre e solo dopo il tuo consenso: i tuoi messaggi, le tue foto e i dati di allenamento che servono per
  rispondere vanno ad Anthropic, che gestisce l'IA. Il tuo nome no. I dati di salute solo con un secondo sì.
- **Il tuo coach.** Chi accetti come coach vede i tuoi allenamenti e i tuoi dati di salute, scrive le tue schede e può far leggere questi dati a un assistente. Lo leggi prima
  di accettare e puoi smettere quando vuoi, in *Persone*.
- **Gli assistenti dei tuoi amici.** Chi vede i tuoi allenamenti può far leggere al proprio assistente gli esercizi e le serie che hai fatto, senza note né battiti, per prepararti una scheda o per confrontare i vostri allenamenti.
- **Una scheda che condividi.** Un amico la riceve sul server in cui si trova. Un link o un codice QR contiene tutta la scheda, con il nome che usi nell'app: chi lo ha può
  leggerla, e non si può ritirare. La pagina che lo apre è su GitHub, che non riceve la scheda.
- **Un invito.** Con un invito hai un profilo sul server di chi invita. Chi lo gestisce vede il tuo nome e quando hai accettato, e conserva i tuoi dati, come su ogni server. Gli altri vedono i tuoi allenamenti solo se li mostri tu.
- **Un assistente tuo** collegato al tuo server legge quello che gli permetti di leggere.
- **Voce.** Le parole diventano testo con il servizio vocale del tuo telefono, secondo le sue regole. L'app non registra e non conserva l'audio.
- **Altri sistemi.** Chi gestisce il server può fargli mandare i nomi di alcuni eventi, come "allenamento iniziato", con il tuo nome su quel server, e copiare gli allenamenti su
  un secondo server.
- **Un orologio Garmin,** solo se lo colleghi: l'app di Garmin sul telefono trasporta l'allenamento in corso, le tue schede e il battito fra orologio e liftTracker,
  secondo le regole di Garmin. Con un iPhone passano dal tuo server, e la pagina in cui colleghi l'orologio è su GitHub.
- **Un orologio Wear OS.** Quando inizia un allenamento, i servizi Google Play del telefono trasmettono all'orologio la richiesta di aprire liftTracker. Non contiene nulla
  su di te né sull'allenamento, che passa dal telefono all'orologio via Bluetooth.
- **Lo store** da cui hai installato l'app può dare allo sviluppatore segnalazioni di errori e numeri di installazioni, secondo le sue regole.

I dati di salute non sono mai usati per la pubblicità, mai venduti e mai mandati ad altri se non come scritto qui.

## Permessi su Android

| Permesso | Perché |
| --- | --- |
| Dispositivi nelle vicinanze, e posizione fino ad Android 11 | Bluetooth con orologio, tapis roulant e sensori. La posizione non viene letta |
| Dati di salute | Come sopra, un tipo alla volta |
| Notifiche, sveglie esatte, vibrazione | La fine di un recupero |
| Rete locale | Un server in casa |

## Conservazione e cancellazione

I dati restano finché non li cancelli. Sul dispositivo: *Impostazioni → Dati e copie → Cancella tutto da questo dispositivo*, oppure togli l'app. Su un server: la stessa
pagina scarica tutto quello che ti riguarda ed elimina te con tutti i tuoi dati, tranne una palestra che hai condiviso, che resta agli altri; le copie di riserva più vecchie spariscono quando le
cancella chi gestisce il server. I permessi si tolgono in qualsiasi momento dalle impostazioni del telefono.

L'app non è pensata per i bambini.

## Domande e modifiche

Scrivi all'indirizzo che trovi nella pagina dell'app nello store. Per domande senza dati personali ci sono anche le
[segnalazioni](https://github.com/PolentaLabs/liftTracker/issues), che chiunque può leggere. Le modifiche a questa pagina sono nella
[sua cronologia](https://github.com/PolentaLabs/liftTracker/commits/main/docs/privacy.it.md).
