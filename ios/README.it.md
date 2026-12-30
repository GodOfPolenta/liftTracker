# ios

App per iPhone e per Apple Watch, in Swift e SwiftUI, senza codice di terzi ([ADR 0022](../docs/adr/0022-iphone-and-apple-watch.md)).
Fanno quello che fanno le app Android e Wear OS: la web app sul telefono, con un server o senza, l'allenamento al polso con i battiti e la velocità
delle spinte con il bilanciere, il tapis roulant che si registra da solo, Apple Salute copiata sul tuo server. Le differenze sono in
[`docs/ios.md`](../docs/ios.md) (in inglese). *[English](README.md)*

**Stato:** compilate e provate da GitHub Actions e nel simulatore. Le usano poche persone, su iPhone veri e un Apple Watch. **Mai provate finora con un tapis roulant.**

## Installare con TestFlight

Chi è iscritto al programma sviluppatori di Apple (a pagamento, annuale) può firmare l'app su GitHub, senza Mac, e darla ad altri con
[TestFlight](https://developer.apple.com/testflight/): i passi sono in [`docs/releasing.md`](../docs/releasing.md#iphone-and-apple-watch-testflight). Chi la
riceve installa l'app *TestFlight* di Apple, apre l'invito e tocca *Installa*; l'app dell'orologio arriva insieme. Una versione dura 90 giorni.

## Installazione con un Apple Account gratuito

La via prevista da Apple è Xcode su un Mac, con il tuo Apple Account: il programma sviluppatori a pagamento non serve. Limiti dell'account
gratuito ([tabella di Apple](https://developer.apple.com/support/compare-memberships/)):

- la firma dura **7 giorni**, poi l'app non si apre finché non la installi di nuovo (sopra quella vecchia, **senza eliminarla**: i dati restano);
- 3 dispositivi, 3 app per dispositivo e 10 nuovi identificativi a settimana (questa app ne usa 3: telefono, conto del recupero, orologio).

1. **Xcode.** Installa dall'App Store Xcode 26 o successivo, in una versione adatta ai sistemi di iPhone e orologio, e `brew install xcodegen`.
2. **Pagina.** L'app contiene la web app, per usarla senza server. Installa [Node.js](https://nodejs.org/) 22 o successivo (`brew install node`), poi nella
   cartella `web` del repository esegui `npm ci` e `ANIMATIONS_URL=https://polentalabs.github.io/liftTracker/animations/ npm run build:local`. Senza questo
   passo l'app si compila lo stesso, ma funziona solo con un server.
3. **Progetto.** Apri Xcode una volta e aggiungi il tuo Apple Account in *Xcode → Settings → Accounts*. Poi, in questa cartella, esegui `scripts/setup.sh`: trova il
   tuo *Personal Team*, dà alle app un identificativo tuo e apre il progetto pronto da firmare. I tuoi dati restano in `Local.xcconfig`, fuori dal repository.
4. **Modalità sviluppatore.** Collega l'iPhone con il cavo e tocca *Autorizza*. Su iPhone e orologio: *Impostazioni → Privacy e sicurezza → Modalità sviluppatore*, attiva, riavvia, conferma.
5. **Avvia** lo schema `LiftTracker` sull'iPhone, poi `LiftTrackerWatch` sull'orologio. Se l'iPhone lo chiede, autorizza il tuo account in *Impostazioni → Generali → VPN e
   gestione dispositivi*.
6. **Inizia.** Apri liftTracker e scegli *Solo questo telefono*, oppure *Collega un server*: scrivi l'indirizzo del tuo server, per esempio `http://192.168.1.10:8000`, e il codice che l'app web mostra in
   *Impostazioni → Dispositivi → Collega un dispositivo*. Consenti rete locale, notifiche e Salute quando lo chiede.
7. **Controlla.** Nelle impostazioni dell'app apri *Controlla l'installazione*: dice fino a quando vale la firma e che cosa manca.

GitHub Actions prepara anche un pacchetto non firmato (`.ipa`), che serve a verificare che l'app si compili. Esistono programmi, anche per Windows, che lo firmano
senza Xcode: non sono di Apple, e gli accordi di Apple chiedono di usare i suoi servizi solo con i suoi strumenti. Non mettere mai Apple Account,
password o certificati in questo repository o in GitHub Actions.

## Compilare da soli

Vedi la [versione inglese](README.md#build-it-yourself).
