# Per iniziare

*[Read in English](getting-started.md)*

Per chi non ha mai installato niente del genere. Serve circa un quarto d'ora e nessun account.

**Sei solo curioso?** La [demo](https://polentalabs.github.io/liftTracker/) è l'app vera con dati inventati. Gira nel
tuo browser, non invia niente e riparte da capo ogni volta che la apri.

## Senza server: un minuto

Se ti alleni per conto tuo e ti basta un dispositivo, apri
l'[app senza server](https://polentalabs.github.io/liftTracker/app/) sul telefono e tocca **Comincia**. Allenamenti,
schede e progressi restano su quel dispositivo. Su iPhone prima aggiungila alla schermata Home: Condividi, poi Aggiungi alla
schermata Home. Ogni tanto salva una copia dalle Impostazioni: i dati non sono in nessun altro posto.

Con un server hai anche più persone, gli stessi dati su ogni dispositivo, i dati di salute e il tuo assistente AI. Puoi
passarci più avanti: il file della copia si carica anche lì. Il resto di questa guida riguarda il server.

## Che cosa serve per il server

- **Un computer acceso mentre ti alleni**: un NAS con Docker, un piccolo server di casa o il tuo PC Windows. I tuoi
  dati stanno lì: non c'è nessuna azienda e nessun cloud di liftTracker.
- **Un telefono** sulla stessa rete Wi-Fi. Vanno bene sia Android sia iPhone.

Della palestra non serve niente in particolare: orologio, tapis roulant e sensori sono facoltativi.

## 1. Installa il server

Scegli uno dei due modi.

### Su un PC Windows

1. Apri **PowerShell** (menu Start, scrivi `powershell`) e installa Docker Desktop:

   ```powershell
   winget install Docker.DockerDesktop
   ```

2. Se lo chiede, riavvia il PC. Apri **Docker Desktop** una volta e aspetta che dica che il motore è in funzione.
3. Di nuovo in PowerShell:

   ```powershell
   mkdir $HOME\lifttracker; cd $HOME\lifttracker
   curl.exe -LO https://raw.githubusercontent.com/PolentaLabs/liftTracker/main/backend/compose.yaml
   docker compose up -d
   ```

   Se Windows chiede se Docker può usare la rete, consentilo sulle reti **private**.
4. Trova l'indirizzo del PC: `ipconfig` lo mostra accanto a **Indirizzo IPv4**, per esempio `192.168.1.20`.

In Docker Desktop → Settings → General attiva l'avvio di Docker all'accesso. Il telefono trova il server solo quando
il PC è acceso.

### Su un NAS

Segui i passi di installazione del
[README del backend](../backend/README.it.md#installazione-su-nas-o-su-qualsiasi-host-docker): spiega Synology,
TrueNAS e qualsiasi computer con Docker. Poi torna qui.

## 2. Crea il tuo profilo

Sul PC apri `http://<indirizzo>:8000/`, con l'indirizzo del PC o del NAS (per esempio `http://192.168.1.20:8000/`).
Usa quell'indirizzo e non `localhost`, così i codici QR funzionano anche sul telefono.

Scrivi il tuo nome e tocca **Comincia**. È tutto: sei dentro, e sei l'amministratore, cioè chi può aggiungere persone.

## 3. Collega il telefono

1. Sul PC: **Impostazioni → Dispositivi → Collega un dispositivo**. Compare un codice QR.
2. Inquadralo con la fotocamera del telefono e apri il link.
3. **Android**: tocca **Apri nell'app** e conferma. Se non hai l'app, il pulsante apre la
   [pagina per scaricarla](https://github.com/PolentaLabs/liftTracker/releases): prendi il file `.apk` che non ha
   `wear` nel nome, installalo e inquadra di nuovo il codice. Puoi anche toccare **Usala nel browser** e non
   installarla mai.
4. **iPhone**: se hai l'app liftTracker, tocca **Apri nell'app** e conferma. Se non ce l'hai, tocca
   **Condividi → Aggiungi alla schermata Home**, apri liftTracker da lì e scrivi il codice che vedi nella pagina.

Un codice vale una volta sola, per dieci minuti. Se è scaduto, chiedine un altro.

## 4. Prima del primo allenamento

Creato il profilo, l'app ti suggerisce queste cose. Puoi saltarle tutte.

- **Descrivi la tua palestra**: bilancieri, dischi e manubri. L'app propone poi solo carichi che puoi comporre.
- **Scrivi una scheda**: gli esercizi che fai, con serie e ripetizioni.
- **Porta qui il tuo storico** dal file CSV di un'altra app, in **Impostazioni → Dati e copie**.

Poi tocca **Allenati**, scegli una scheda e spunta ogni serie quando la finisci.

## 5. Le altre persone, i gruppi e il coach

In **Impostazioni → Persone su questo server** tocca **Crea un invito**. A una sola persona invii il link: vale una volta, per 7 giorni.
Per più persone, per esempio in una palestra, stampi il cartello con il codice QR. Scegli tu se l'invito dà anche gli attrezzi di una palestra e un gruppo. Chi lo apre legge che cosa riceve e accetta. Ognuno ha i suoi allenamenti e vede solo quelli. Per usare la stessa palestra,
aprila e attiva la condivisione: gli altri la usano così com'è o se ne fanno una copia da modificare, a meno che tu non
lasci modificare anche la tua. A chi è registrato ma non è in un gruppo con te basta
**Condividi una copia con un codice QR**, nella stessa pagina. In fondo, **Passa la proprietà** affida a un altro una palestra
condivisa.

Un server può ospitare più **gruppi** che non sanno nulla l'uno dell'altro, per esempio la famiglia e alcuni amici. Si
creano nella stessa pagina; una persona può stare in più gruppi, e una palestra si condivide con i gruppi che scegli.

Nessuno vede gli altri finché non lo decide, nella voce **Persone** in basso, che compare quando sul server c'è più di una persona:

- Gli **amici** dello stesso gruppo che attivano entrambi la condivisione vedono gli uni degli altri gli allenamenti e le
  schede. Mai il peso o i dati di salute. Ognuno sceglie se gli amici vedono battiti, note della scheda e note della
  sessione; queste ultime all'inizio sono spente.
- Il **coach** è la persona che scegli per un gruppo, oppure chi invita da solo qualcuno in **Persone → Allena una persona**, con un codice QR o un link. Chi accetta gli lascia vedere allenamenti e dati di salute,
  scrivere le schede e lasciare commenti, anche con l'aiuto di un assistente AI. Può smettere quando vuole.

Ognuno può collegare il proprio assistente AI in **Impostazioni → Assistente AI**.

## Tenerla in ordine

- **Aggiornamento:** su Windows, `cd $HOME\lifttracker; docker compose pull; docker compose up -d`. Per un NAS vedi il
  README del backend.
- **Backup:** `docker compose cp backend:/data ./backup` copia tutto nella cartella `backup`. Tienine una copia su un
  altro disco.
- **Telefono perso:** scollegalo da **Impostazioni → Dispositivi**.
- **I tuoi dati:** **Impostazioni → Dati e copie** crea un file ZIP con tutto quello che il server conserva di te. Da lì
  una persona può anche eliminare il proprio profilo; chi gestisce il server può eliminare un'altra persona da
  **Persone su questo server**. I tuoi backup conservano i dati eliminati finché non cancelli anche quelli.
- **Fuori casa:** la pagina ha bisogno del server. Per installarla come app che funziona anche senza rete, e per
  raggiungerla da fuori in sicurezza, vedi "HTTPS" nel [README del backend](../backend/README.it.md). Non aprire mai la
  porta sul router.

## Se qualcosa non va

| Che cosa vedi | Che cosa fare |
| --- | --- |
| La pagina non si apre sul PC | Docker Desktop deve essere in funzione; `docker compose ps` deve mostrare `running` |
| Si apre sul PC ma non sul telefono | Stessa rete Wi-Fi, non quella ospiti; usa l'indirizzo del PC, non `localhost`; consenti Docker nel firewall di Windows sulle reti private |
| "Il codice è sbagliato, già usato o scaduto" | Chiedine uno nuovo: ogni codice vale una volta |
| L'app non si apre dal codice QR | Installa l'ultima versione, oppure scrivi l'indirizzo e il codice nelle sue impostazioni del server |
| Non è rimasto nessun dispositivo collegato | Crea un token da riga di comando: vedi il [README del backend](../backend/README.it.md) |

Altro? [Apri una segnalazione](https://github.com/PolentaLabs/liftTracker/issues/new/choose).
