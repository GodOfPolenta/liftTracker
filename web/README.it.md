# web

La web app di liftTracker: schede, allenamento con l'orario di ogni serie, storico e
attrezzatura della palestra, nel browser su Android, iPhone o PC. La serve il
[backend](../backend/) dallo stesso container e dalla stessa porta, funziona senza rete
una volta aperta e si può installare nella schermata Home.

English (con le istruzioni per sviluppare): [README.md](README.md).

**Allenati** mostra la settimana, la scheda a cui tocca (quella fatta da più tempo) e le
altre. Una scheda e un allenamento hanno come icona la parte del corpo che allenano di
più, colorata in base alle serie di ogni muscolo; una sessione di cardio o un allenamento
con un solo esercizio ha la figura di quell'esercizio. **Storico** elenca insieme pesi e
cardio, settimana per settimana, e **Progressi** ha il calendario dell'anno, la costanza, quanto sei più forte rispetto a prima, i muscoli della settimana, gli
andamenti, ogni esercizio con il carico tenuto per tre serie e i dati di salute inviati dal telefono (passi, sonno, peso). L'app segue il tema chiaro o scuro del dispositivo.

Telefono e PC usano la stessa app: su uno schermo largo le schede passano a sinistra, le
pagine usano due colonne e la figura di un esercizio sta accanto alle sue serie. Se il
server contiene due stili di animazioni, in **Impostazioni → Immagini degli esercizi** scegli quale vedere. La lingua, italiano o inglese, è in Lingua e unità di misura.

Un allenamento è una pagina sola con tutti gli esercizi richiusi: quello in corso è
aperto, il successivo si apre da solo, e con un tocco apri o chiudi quello che vuoi.

Durante l'allenamento la barra in basso mostra il recupero in corso e la prossima serie
da fare, con un solo pulsante per spuntarla. Le serie di avvicinamento si regolano sul
carico di lavoro, una correzione a una serie vale anche per quelle ancora da fare, un
superset alterna gli esercizi e fa recuperare dopo ogni giro (e tra un esercizio e l'altro, se la scheda lo dice), e gli esercizi finiti si
richiudono. Dentro l'app Android le serie si possono confermare anche da un orologio Wear OS
(vedi [`android/README.md`](../android/README.md)),
che registra anche i battiti: lo **Storico** li mostra per esercizio, nei recuperi e nel tempo.

Finito l'allenamento, la sua pagina chiede com'è andata: ripetizioni rimaste dopo l'ultima
serie di ogni esercizio, energia, dolore, altro. Ogni risposta è facoltativa. Nella stessa
pagina compaiono i commenti di un assistente collegato con MCP, e in **Impostazioni →
Assistente AI** ci sono le note che tiene su di te, da correggere o eliminare.

Dove il server ha un suo assistente, **Schede → Chiedi all'assistente** apre una chat, scritta o a voce
([`backend/README.it.md`](../backend/README.it.md), "Assistente dentro l'app").

## Come si usa

1. Installa o aggiorna il backend (versione 0.4 o successiva): vedi
   [`backend/README.it.md`](../backend/README.it.md).
2. Apri `http://<indirizzo del server>:8000/`. Su un server nuovo chiede il tuo nome e crea il primo profilo; su
   ogni altro chiede il codice mostrato da un dispositivo già collegato (**Impostazioni → Dispositivi →
   Collega un dispositivo**).
3. In **Impostazioni** (l'icona in alto a destra in **Allenati**), alla voce **Palestra e
   recupero**, inserisci una volta bilancieri, dischi e
   manubri. Chi usa lo stesso server può condividere una sola palestra.
4. Crea una scheda, oppure falla scrivere al tuo assistente attraverso il server MCP:
   le sue proposte compaiono in **Schede**, dove le approvi o le rifiuti.
5. **Allenati → scegli una scheda.** Spunta ogni serie quando la finisci. L'app salva
   l'orario, così la pagina dell'allenamento mostra poi dove è andato il tempo.

**Per installarla e usarla senza rete serve HTTPS.** Con `http://` nella rete di casa
l'app funziona in una scheda del browser finché il server è raggiungibile. Per
installarla e usarla senza rete, metti il backend dietro HTTPS (vedi "HTTPS" nel README
del backend).

Dopo un aggiornamento del server l'app passa da sola alla versione nuova, nella pagina
iniziale o nell'elenco degli allenamenti, mai durante un allenamento.

Su iPhone e iPad: apri l'indirizzo in Safari, poi Condividi → Aggiungi a Home. Lì la
vibrazione non è disponibile e il timer di recupero suona solo con l'app in primo piano.

## Senza server

`npm run build:local` costruisce l'app che tiene tutto sul dispositivo, da mettere su un sito statico: il contratto
è in [`docs/local-mode.md`](../docs/local-mode.md) (in inglese). Per provarla sul tuo PC:

```powershell
npm run build:local
npx vite preview --mode serverless --outDir dist-local   # http://localhost:4173
```

Qui gli esercizi mostrano le icone: le animazioni arrivano da `../animations/`, o dall'indirizzo messo in
`$env:ANIMATIONS_URL` quando la costruisci. `.github/workflows/demo.yml` la pubblica accanto alla demo, in `app/`.

**Impostazioni → Dati e copie → Copia di sicurezza** salva un file. L'app su un server carica lo stesso file: è così che ci si
passa. Una copia salvata su un server fa la strada inversa, verso l'app senza server.

## Demo pubblica

`npm run build:demo` costruisce la stessa app senza server, con dati inventati in italiano e inglese: ogni visita
riparte da capo. `.github/workflows/demo.yml` la pubblica su GitHub Pages da `main`. Per vederla sul tuo PC segui i
comandi in [README.md](README.md#public-demo).

## Giro dell'app

`npm run walk` apre in Chrome tutte le pagine della demo, nelle misure di un telefono e di un PC, e prova il tasto indietro: cosa controlla è
scritto in [`docs/checks.md`](../docs/checks.md). `npm run screens` salva le immagini delle pagine in `walk/screens/`, per chi le deve
giudicare. Servono Google Chrome installato e la demo già costruita. I comandi sono nel README in inglese, "Walk through the app".

## Portare lo storico da un'altra app

Esporta gli allenamenti dall'altra app come file CSV (una riga per serie), poi nella
web app apri **Impostazioni** (l'icona in alto a destra in **Allenati**), vai a **Dati e copie**, **Importa lo storico** e scegli il file. Prima vedi che cosa
verrebbe importato (allenamenti, periodo, esercizi non trovati nel catalogo) e non
viene salvato niente finché non confermi. Gli allenamenti che hai già vengono saltati,
quindi lo stesso file si può inviare due volte senza doppioni. Serve il backend 0.5 o
successivo; il formato è in [`docs/api.md`](../docs/api.md) ("Import").

## Immagini degli esercizi

Ogni esercizio mostra un'icona di `public/exercise-icons/` (render di questo progetto da un
corpo MakeHuman, CC0; le icone sono AGPL), altrimenti la figura con i suoi muscoli. `exercise-icons/drawn/` contiene
le stesse icone per chi sceglie la figura disegnata nelle **Impostazioni**, prese dalle animazioni
disegnate di [exercise-animations](https://github.com/PolentaLabs/exercise-animations) (AGPL).
`exercise-icons/woman/` le contiene con la figura femminile, dalla stessa raccolta.
`src/lib/art.ts` dice quale immagine appartiene a
quale esercizio; per aggiungerne o usare un altro set basta cambiare i file e la sua
tabella. Foto o clip installate sul server hanno la precedenza sull'icona, che sta al loro posto finché non sono caricate.

## Mappa dei muscoli

Un allenamento finito e ogni settimana in **Storico** e **Progressi** mostrano il corpo
davanti e dietro, con ogni muscolo colorato in base alle serie ricevute (1 per i
muscoli principali, 0,5 per i secondari). Le frecce portano indietro
nelle settimane. La figura in `src/assets/figure-*.webp` è una resa 3D di questo progetto
(AGPL) di un corpo MakeHuman (CC0); accanto a ogni lato, `figure-*-map.png` contiene il
numero del muscolo di ogni pixel e `src/lib/paint.ts` lo colora. Nelle impostazioni si può
scegliere la figura disegnata (`body-*.svg`). `src/lib/muscles.ts` dice quali parti della
figura colora ogni muscolo del catalogo. `src/lib/focus.ts` sceglie il lato della figura
usato come icona di una scheda o di un allenamento.

## Aspetto

Bianco e nero, così il colore ha sempre un significato: rosso-arancio per i muscoli
allenati e i dati, verde per una serie fatta. Il carattere è
[Barlow](https://github.com/jpt/barlow) di Jeremy Tribby, con licenza SIL Open Font License
(`src/assets/fonts/barlow-OFL.txt`), incluso nell'app.
