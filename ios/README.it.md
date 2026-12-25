# ios

App per iPhone e per Apple Watch, in Swift e SwiftUI, senza codice di terzi ([ADR 0022](../docs/adr/0022-iphone-and-apple-watch.md)).
Fanno quello che fanno le app Android e Wear OS: la web app sul telefono, l'allenamento al polso con i battiti,
il tapis roulant che si registra da solo, Apple Salute copiata sul tuo server. Le differenze sono in
[`docs/ios.md`](../docs/ios.md) (in inglese). *[English](README.md)*

**Stato:** compilate e provate da GitHub Actions e nel simulatore. **Mai provate finora su iPhone, Apple Watch o tapis roulant veri.**

## Non servono un Mac né il programma sviluppatori a pagamento

GitHub Actions prepara un pacchetto **non firmato** (`.ipa`). Lo firmi a casa con il tuo Apple Account gratuito e lo
installi via USB. Limiti di Apple per gli account gratuiti:

- la firma dura **7 giorni**, poi l'app non si apre finché non la firmi di nuovo (i dati restano, non eliminare l'app);
- 3 app per dispositivo e 10 nuovi identificativi a settimana (questa app ne usa 2: telefono e orologio).

Non mettere mai Apple Account, password o certificati in questo repository o in GitHub Actions. Conviene un secondo
Apple Account, usato solo per firmare.

## Installazione da Windows

1. **Pacchetto.** Su GitHub apri *Actions → iOS*, scegli l'ultima esecuzione verde e scarica `liftTracker-ipa` (serve l'accesso a GitHub).
   Estrai lo zip: dentro c'è `liftTracker-<versione>-unsigned.ipa`.
2. **Driver Apple.** Installa Dispositivi Apple dal Microsoft Store (PowerShell: `winget install --id 9NP83LWLPZ9K --source msstore`). Collega l'iPhone con il
   cavo, sbloccalo e tocca *Autorizza*.
3. **Programma che firma.** Per il telefono dovrebbe andare bene qualunque programma che firma e installa un `.ipa` con un
   account gratuito. Per l'orologio deve firmare e installare anche l'app contenuta nel pacchetto: [WatchBridge](https://github.com/AdminZachary/WatchBridge) è
   gratuito, per Windows, e lo fa (progetto indipendente, ancora giovane).
4. **Modalità sviluppatore.** Sull'iPhone: *Impostazioni → Privacy e sicurezza → Modalità sviluppatore*, attiva, riavvia, conferma.
   Sull'orologio la stessa voce compare dopo che il computer l'ha chiesta (WatchBridge ha un passaggio apposta).
5. **Firma e installa** l'`.ipa` con il tuo Apple Account e il codice che manda Apple.
6. **Autorizza.** Sull'iPhone: *Impostazioni → Generali → VPN e gestione dispositivi*, tocca il tuo account, *Autorizza*. La prima volta serve internet.
7. **Server.** Apri liftTracker, scrivi l'indirizzo del tuo server, per esempio `http://192.168.1.10:8000`, e il token (si crea come
   nella [guida del backend](../backend/README.it.md)). Consenti rete locale, notifiche e Salute quando lo chiede.
8. **Controlla.** Nelle impostazioni dell'app apri *Controlla l'installazione*: dice fino a quando vale la firma e che cosa manca.

### Rinnovo ogni settimana

Prima che passino i 7 giorni firma e installa di nuovo lo stesso `.ipa` sopra l'app che c'è, **senza eliminarla**: i dati restano. Il rinnovo automatico
di WatchBridge (0.1.9) vale per le app solo iPhone, non per quelle con l'app per l'orologio come questa, quindi si fa a mano.

### Battiti e Apple Salute

Serve la funzione HealthKit **nella firma**, non solo nel pacchetto. La tabella di Apple la comprende per gli account
gratuiti, ma non tutti i programmi che firmano la chiedono. Senza, il resto funziona: serie, recupero, tapis roulant.
*Controlla l'installazione* dice in quale caso sei. Per ora WatchBridge non la chiede.

## Compilare da soli

Vedi la [versione inglese](README.md#build-it-yourself).
