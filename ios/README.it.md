# ios

App per iPhone e per Apple Watch, in Swift e SwiftUI, senza codice di terzi ([ADR 0022](../docs/adr/0022-iphone-and-apple-watch.md)).
Fanno quello che fanno le app Android e Wear OS: la web app sul telefono, l'allenamento al polso con i battiti,
il tapis roulant che si registra da solo, Apple Salute copiata sul tuo server. Le differenze sono in
[`docs/ios.md`](../docs/ios.md) (in inglese). *[English](README.md)*

**Stato:** compilate e provate da GitHub Actions e nel simulatore. **Mai provate finora su iPhone, Apple Watch o tapis roulant veri.**

## Installazione con un Apple Account gratuito

La via prevista da Apple è Xcode su un Mac, con il tuo Apple Account: il programma sviluppatori a pagamento non serve. Limiti dell'account
gratuito ([tabella di Apple](https://developer.apple.com/support/compare-memberships/)):

- la firma dura **7 giorni**, poi l'app non si apre finché non la installi di nuovo (sopra quella vecchia, **senza eliminarla**: i dati restano);
- 3 dispositivi, 3 app per dispositivo e 10 nuovi identificativi a settimana (questa app ne usa 2: telefono e orologio).

1. **Xcode.** Installa dall'App Store Xcode 26 o successivo, in una versione adatta ai sistemi di iPhone e orologio, e `brew install xcodegen`.
2. **Progetto.** In questa cartella esegui `xcodegen`, apri `LiftTracker.xcodeproj` e aggiungi il tuo Apple Account in *Xcode → Settings → Accounts*. Per
   entrambi i target, in *Signing & Capabilities*, attiva *Automatically manage signing*, scegli il tuo *Personal Team* e metti un identificativo tuo
   (quello dell'orologio è quello del telefono seguito da `.watchkitapp`; lo stesso va in `WKCompanionAppBundleIdentifier` dell'app per l'orologio).
3. **Modalità sviluppatore.** Collega l'iPhone con il cavo e tocca *Autorizza*. Su iPhone e orologio: *Impostazioni → Privacy e sicurezza → Modalità sviluppatore*, attiva, riavvia, conferma.
4. **Avvia** lo schema `LiftTracker` sull'iPhone, poi `LiftTrackerWatch` sull'orologio. Se l'iPhone lo chiede, autorizza il tuo account in *Impostazioni → Generali → VPN e
   gestione dispositivi*.
5. **Server.** Apri liftTracker, scrivi l'indirizzo del tuo server, per esempio `http://192.168.1.10:8000`, e il token (si crea come nella
   [guida del backend](../backend/README.it.md)). Consenti rete locale, notifiche e Salute quando lo chiede.
6. **Controlla.** Nelle impostazioni dell'app apri *Controlla l'installazione*: dice fino a quando vale la firma e che cosa manca.

GitHub Actions prepara anche un pacchetto non firmato (`.ipa`), che serve a verificare che l'app si compili. Esistono programmi, anche per Windows, che lo firmano
senza Xcode: non sono di Apple, e gli accordi di Apple chiedono di usare i suoi servizi solo con i suoi strumenti. Non mettere mai Apple Account,
password o certificati in questo repository o in GitHub Actions.

## Compilare da soli

Vedi la [versione inglese](README.md#build-it-yourself).
