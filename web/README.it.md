# web

La web app di liftTracker: routine, allenamento con l'orario di ogni serie, storico e
attrezzatura della palestra, nel browser su Android, iPhone o PC. La serve il
[backend](../backend/) dallo stesso container e dalla stessa porta, funziona senza rete
una volta aperta e si può installare nella schermata Home.

English (con le istruzioni per sviluppare): [README.md](README.md).

## Come si usa

1. Installa o aggiorna il backend (versione 0.4 o successiva): vedi
   [`backend/README.it.md`](../backend/README.it.md).
2. Apri `http://<indirizzo del server>:8000/` e incolla il tuo token personale (`lt_…`).
3. In **Altro → Palestra e attrezzatura** inserisci una volta bilancieri, dischi e
   manubri. Chi usa lo stesso server può condividere una sola palestra.
4. Crea una routine, oppure falla scrivere al tuo assistente attraverso il server MCP:
   le sue proposte compaiono in **Routine**, dove le approvi o le rifiuti.
5. **Allenati → scegli una routine.** Spunta ogni serie quando la finisci. L'app salva
   l'orario, così la pagina dell'allenamento mostra poi dove è andato il tempo.

**Per installarla e usarla senza rete serve HTTPS.** Con `http://` nella rete di casa
l'app funziona in una scheda del browser finché il server è raggiungibile. Per
installarla e usarla senza rete, metti il backend dietro HTTPS (vedi "HTTPS" nel README
del backend).

Su iPhone e iPad: apri l'indirizzo in Safari, poi Condividi → Aggiungi a Home. Lì la
vibrazione non è disponibile e il timer di recupero suona solo con l'app in primo piano.

## Portare lo storico da un'altra app

Esporta gli allenamenti dall'altra app come file CSV (una riga per serie), poi nella
web app apri **Altro → Importa lo storico** e scegli il file. Prima vedi che cosa
verrebbe importato (allenamenti, periodo, esercizi non trovati nel catalogo) e non
viene salvato niente finché non confermi. Gli allenamenti che hai già vengono saltati,
quindi lo stesso file si può inviare due volte senza doppioni. Serve il backend 0.5 o
successivo; il formato è in [`docs/api.md`](../docs/api.md) ("Import").
