# backend

Backend di liftTracker da installare in casa: il punto unico per **allenamenti,
schede, attrezzatura della palestra e registrazioni dei sensori** (ADR 0015). API:
[`docs/api.md`](../docs/api.md) (in inglese). Espone anche un server MCP (sotto), così
un assistente AI può leggere i tuoi allenamenti e scrivere le schede. Dalla versione
0.4 lo stesso container serve anche la [web app](../web/README.it.md) su `/`: apri
`http://<indirizzo del server>:8000/` dal telefono o dal PC. Parti da zero?
Comincia da [Per iniziare](../docs/getting-started.it.md).

- Un solo container Docker; i dati stanno in un volume Docker (database SQLite e file
  delle registrazioni).
- Ogni richiesta richiede un token personale. Un dispositivo riceve il suo quando lo colleghi con un codice; il
  server ne salva solo l'hash.
- Immagine: `ghcr.io/polentalabs/lifttracker-backend` (amd64 e arm64), costruita dalla
  CI. Il tag `latest` segue `main`; le release hanno un tag di versione come `0.1.0`.

## Installazione su NAS o su qualsiasi host Docker

Serve una macchina con Docker e Docker Compose (Synology Container Manager, QNAP
Container Station, Unraid, TrueNAS o un PC Linux).

1. Crea una cartella sul NAS, per esempio `lifttracker`, e copiaci
   [`compose.yaml`](compose.yaml) e [`.env.example`](.env.example). Rinomina la copia
   di `.env.example` in `.env` e cambia la porta se la 8000 è già occupata.
2. Avvialo:
   - **Da riga di comando (SSH):** entra nella cartella con `cd` ed esegui
     `docker compose up -d`.
   - **Synology Container Manager:** Progetto → Crea, scegli la cartella (trova da
     solo `compose.yaml`) e conferma.
3. Verifica: dal browser di un dispositivo in casa apri `http://<indirizzo del NAS>:8000/healthz`.
   Deve rispondere `{"status":"ok"}`.
4. Apri `http://<indirizzo del NAS>:8000/` e scrivi il tuo nome: il primo profilo è il tuo e sei
   l'amministratore. Se altri possono raggiungere il server prima di te (a noleggio, non in casa), imposta prima
   `LIFTTRACKER_SETUP_CODE` in `.env`: la pagina lo chiederà.
5. Collega il telefono: **Impostazioni → Dispositivi → Collega un dispositivo**, poi inquadra il codice QR
   con la sua fotocamera. Nella stessa pagina si aggiungono le altre persone.

La riga di comando fa lo stesso e altro, per esempio se hai perso tutti i dispositivi:
`docker compose exec backend lifttracker-admin create-user alice`, `create-token alice --label pc`,
`revoke alice` (tutti i token) o `revoke alice --label phone`, `list-users`, `list-tokens alice`. Un token (`lt_…`)
viene mostrato **una sola volta** e si può scrivere dove l'app chiede un codice. Su Synology senza SSH: apri il
container → Terminale → Crea → `bash` e togli `docker compose exec backend`.

### TrueNAS SCALE 24.10 o successivo

1. **Datasets → Add Dataset** sul tuo pool, nome `lifttracker`, preset *Apps*.
2. **Apps → Discover Apps → ⋮ (in alto a destra) → Install via YAML**, nome
   `lifttracker`, e incolla (al posto di `tank` metti il nome del tuo pool):

   ```yaml
   services:
     backend:
       image: ghcr.io/polentalabs/lifttracker-backend:latest
       pull_policy: always
       restart: unless-stopped
       user: "568:568"
       cap_drop: [ALL]
       security_opt: ["no-new-privileges:true"]
       read_only: true
       tmpfs: [/tmp]
       ports:
         - "8000:8000"
       volumes:
         - /mnt/tank/lifttracker:/data
   ```

   L'utente 568 è l'utente `apps` di TrueNAS, proprietario dei dataset creati con il
   preset *Apps*.
3. Da un dispositivo in casa apri `http://<indirizzo del NAS>:8000/healthz`: deve
   rispondere `{"status":"ok"}`.
4. Apri `http://<indirizzo del NAS>:8000/` e crea il tuo profilo, come nei passi 4 e 5 qui sopra. La riga di comando
   è in **Apps → lifttracker → Workloads → Shell** (icona `>_`).
5. Aggiornamento: modifica l'app e salva. Con `pull_policy: always` ogni salvataggio
   scarica l'ultima `latest`; senza quella riga Docker continua a usare l'immagine che ha
   già. I dati restano nel dataset.
6. **Copie automatiche:** **Data Protection → Periodic Snapshot Tasks → Add**. Dataset: quello
   montato su `/data`; Snapshot Lifetime: `1 month`; Schedule: Daily; Save. Il server può
   restare acceso: uno snapshot ZFS è istantaneo e contiene il database insieme al suo
   journal, quindi SQLite lo apre come dopo un'interruzione di corrente. Serve che tutta
   `/data` stia in un solo dataset. Per tornare indietro ferma l'app, poi **Datasets →
   (dataset) → Manage Snapshots → Rollback** (si perde tutto ciò che è stato salvato dopo) e
   riavviala. Gli snapshot stanno sugli stessi dischi: per una copia che sopravviva a un pool
   rotto aggiungi una **Replication Task** verso un altro.

**Aggiornamento:** `docker compose pull && docker compose up -d` (Container Manager:
Progetto → Azione → Compila / Aggiorna immagine). Le animazioni degli esercizi non fanno parte dell'immagine: il server le scarica da GitHub
in `/data/animations`, circa 1 GB la prima volta e poi solo quelle nuove o cambiate, mentre è già in funzione.

**Backup:** i dati sono nel volume Docker `lifttracker_lifttracker-data`. Includi nel
backup la cartella dei volumi Docker del NAS, oppure copiali fuori con
`docker compose cp backend:/data ./backup`. La cartella `animations` si può escludere: il server la scarica di nuovo.

## Assistente dentro l'app

Facoltativo: una chat, scritta o a voce, che legge gli allenamenti di una persona e propone schede, anche dalla foto di una scheda su carta,
e raccoglie le segnalazioni sull'app per l'amministratore
(contratto e protezioni: [`docs/assistant.md`](../docs/assistant.md), in inglese). La paga chi gestisce il server.

1. Nella [Claude Console](https://platform.claude.com/) crea un workspace solo per liftTracker e dagli un limite di spesa mensile.
2. Crea una chiave API in quel workspace. Scrivila solo nel file `.env` accanto a `compose.yaml` (su TrueNAS, nelle variabili d'ambiente
   dell'app), come `LIFTTRACKER_AI_KEY`. Non metterla mai nell'app, in una chat o in un repository.
3. Riavvia il backend. Deve poter raggiungere `api.anthropic.com`.
4. L'amministratore trova la chat in **Schede**. Per gli altri si attiva in **Impostazioni → Persone su questo server**,
   dove si vede anche il consumo del mese. Ognuno accetta prima che venga inviato qualcosa.

Di base una persona può usare 5 USD al mese e tutto il server 20 USD: si cambiano con `LIFTTRACKER_AI_PERSON_USD` e
`LIFTTRACKER_AI_SERVER_USD`. `LIFTTRACKER_AI_MODEL` sceglie un modello più economico. La voce nel browser richiede un indirizzo `https`.

### Solo la strada verso l'AI

Un server che altri raggiungono da internet può stare in una rete Docker chiusa, così non può uscire verso internet né verso la rete di
casa. Per dargli l'assistente e nient'altro, aggiungi un piccolo contenitore di passaggio. Nella rete chiusa risponde al nome `api.anthropic.com` e lascia passare
solo i collegamenti a quell'indirizzo. Non vede né i messaggi né la chiave: sono cifrati tra il backend e l'AI.

```yaml
services:
  backend:
    environment:
      LIFTTRACKER_AI_KEY: ${LIFTTRACKER_AI_KEY:-}
    networks: [closed]

  way-to-ai:
    image: nginxinc/nginx-unprivileged:stable-alpine
    restart: unless-stopped
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 64m
    pids_limit: 50
    configs:
      - source: way-to-ai
        target: /etc/nginx/nginx.conf
    networks:
      closed:
        aliases: [api.anthropic.com]
      out: {}

configs:
  way-to-ai:
    content: |
      worker_processes 1;
      pid /tmp/nginx.pid;
      error_log /dev/stderr warn;
      events { worker_connections 64; }
      stream {
        resolver 1.1.1.1 9.9.9.9 ipv6=off;
        map $$ssl_preread_server_name $$destination {
          api.anthropic.com api.anthropic.com:443;
          default "";
        }
        server {
          listen 443;
          ssl_preread on;
          proxy_connect_timeout 10s;
          proxy_timeout 300s;
          proxy_pass $$destination;
        }
      }

networks:
  closed:
    internal: true
    enable_ipv6: false
    driver_opts:
      # Senza, l'app raggiunge ancora la macchina su cui gira Docker.
      com.docker.network.bridge.inhibit_ipv4: "true"
  out: {}
```

Serve anche qualcosa che faccia entrare le persone, per esempio il contenitore di un tunnel in tutte e due le reti. Per un server così usa una chiave a parte, con un suo
limite di spesa.

## Server MCP (per un assistente AI)

Il backend espone anche un server [MCP](https://modelcontextprotocol.io) su `/mcp`
(contratto: [`docs/mcp.md`](../docs/mcp.md), in inglese). Un assistente AI può così
elencare i tuoi allenamenti, leggere serie e storico di un esercizio, decodificare le
registrazioni dei sensori e, dalla versione 0.3, cercare nel catalogo degli esercizi,
leggere l'attrezzatura della palestra e scrivere le schede. Una scheda scritta
dall'assistente aspetta la tua approvazione, a meno che tu non attivi le modifiche
dirette nel profilo. Usa lo stesso tipo di token dell'app e vede solo i dati
dell'utente del token.

Su un server in casa ti colleghi da un programma sulla stessa rete, come Claude Code su un PC (passi qui sotto). Le chat di
Claude e ChatGPT mandano le richieste da internet, quindi non lo raggiungono.

**Inviti dall'iPhone.** Imposta `LIFTTRACKER_IPHONE_APP` con la pagina da cui si installa l'app per iPhone: chi apre un invito da un iPhone la trova lì. Senza, gli viene proposto il browser.

**Su un server con un indirizzo HTTPS pubblico** imposta `LIFTTRACKER_PUBLIC_URL` con quell'indirizzo, per esempio
`https://lift.example.org`, e riavvialo. Ognuno può allora collegare il proprio assistente: **Impostazioni → Assistente AI**
mostra l'indirizzo da dargli e dove. L'assistente riporta la persona su liftTracker, dove sceglie se può modificare i dati e
leggere quelli di salute. Vede solo i dati di chi l'ha collegato e si scollega da **Dispositivi**.
Quello che legge arriva all'azienda che lo gestisce. Quali assistenti possono farlo:
[`docs/mcp.md`](../docs/mcp.md), "Connecting with a sign-in".

Con Claude Code in casa:

1. Aggiorna il backend alla versione 0.3 o successiva (TrueNAS: **Apps → lifttracker →
   Update**, oppure `docker compose pull && docker compose up -d`).
2. Crea un token solo per Claude, così puoi revocarlo da solo (nella shell dell'app,
   come nei passi di installazione):

   ```sh
   lifttracker-admin create-token <nome> --label claude-pc --ai
   ```

   `--ai` segna come scritto da un assistente ciò che il token scrive. Aggiungi
   `--read-only` per un token che può solo leggere.

3. Sul PC, in PowerShell, registra il server per il tuo utente Windows (sostituisci
   indirizzo e token):

   ```powershell
   claude mcp add --transport http --scope user lifttracker http://<indirizzo NAS>:8000/mcp --header "Authorization: Bearer lt_..."
   ```

   `--scope user` salva il token nel tuo profilo utente (`%USERPROFILE%\.claude.json`),
   fuori da qualsiasi repository. Non metterlo mai in un file `.mcp.json` dentro la
   cartella di liftTracker: il repository è pubblico.
4. Avvia `claude` e scrivi `/mcp`: `lifttracker` deve risultare connesso. Poi chiedi,
   per esempio, "elenca i miei allenamenti liftTracker di questa settimana".

Dalla versione 0.39 il server dà a ogni assistente anche le
[regole per scrivere le schede](src/lifttracker_backend/routine_guide.md) (in inglese): recuperi, superset,
riscaldamento, carichi. Quello che vale solo per te va nelle note dell'assistente, nell'app.

Per togliere l'accesso: `lifttracker-admin revoke <nome> --label claude-pc`.

Dalla versione 0.36 il comando del passo 3 lo prepara l'app, senza shell: **Impostazioni → Assistente AI**. Si scollega da **Dispositivi**, come ogni dispositivo. L'assistente di un coach può lavorare
anche per chi ha accettato quel coach, una persona alla volta (vedi "For a coach" in [`docs/mcp.md`](../docs/mcp.md)).

Un assistente per due atleti: crea un token `--ai` per ciascun utente e registra il
server una volta per token con nomi diversi (`lifttracker-anna`, `lifttracker-bruno`).
L'assistente lavora così sui dati di entrambi dallo stesso PC, e il nome del server dice
di chi sono i dati che uno strumento tocca.

Con un token di questo tipo l'assistente legge tutto, propone le schede (le approvi tu
nell'app) e può correggere direttamente un allenamento registrato o l'attrezzatura
della palestra; ogni correzione è conservata con la copia precedente (`list_changes`),
così si può annullare.

Dalla versione 0.18 l'assistente ha anche ciò che serve a un coach: un quadro da cui
partire (settimane recenti, esercizi pronti per più carico, che cosa ancora non sa),
note che restano tra una conversazione e l'altra (obiettivi, limiti, decisioni),
commenti su un allenamento e piccole modifiche a una scheda. In Claude Code le
richieste già pronte `weekly_review` e `next_block` compaiono tra i comandi `/` del
server.

## Un secondo server per gli amici

Puoi tenere i tuoi dati su un server in casa e condividere lo stesso gli allenamenti con gli amici, su un altro server
liftTracker che loro raggiungono. Il tuo manda lì le copie e ti mostra i loro allenamenti. Ogni collegamento parte dal
tuo, che quindi resta chiuso.

1. Sul tuo server imposta `LIFTTRACKER_COPY_URL` con l'indirizzo dell'altro, per esempio `https://lift.example.org`, e
   riavvialo.
2. Sull'altro server, nel tuo profilo: **Impostazioni → Dispositivi → Collega un dispositivo**. Annota il
   codice. In **Persone** attiva la condivisione con il gruppo.
3. Sul tuo server: **Persone → Copia su un altro server**, e scrivi lì il codice.

Si copiano gli allenamenti finiti con battito e note, le sessioni sul tapis roulant, le schede, i tuoi esercizi e la
tua palestra. Mai il peso, le misure, il sonno e gli altri dati di salute, né come ti sei sentito. Ogni persona del tuo
server decide per sé. I tuoi amici compaiono in **Persone** del tuo server. Per smettere usa la stessa pagina; quello che è già stato copiato si elimina sull'altro server.

## HTTPS (per installare la web app e usarla senza rete)

I browser installano una web app, e la fanno funzionare senza rete, solo con HTTPS.
Puoi avere un certificato vero senza aprire porte verso internet:

1. Procurati un nome di dominio tuo (pochi euro l'anno), oppure un nome DNS dinamico
   gratuito il cui fornitore supporti la validazione via DNS.
2. Avvia sul NAS, accanto al backend, un reverse proxy (Caddy, Traefik o Nginx Proxy
   Manager) e fagli chiedere un certificato Let's Encrypt con la **verifica DNS**:
   l'autorità controlla un record DNS, non il tuo server, quindi non esponi nulla.
3. Fai puntare il nome (per esempio `gym.example.org`) all'indirizzo **privato** del
   NAS, nel DNS locale del router oppure con un record DNS pubblico che contiene
   l'indirizzo privato. Il proxy inoltra a `http://<NAS>:8000`.
4. Apri `https://gym.example.org/` da casa, o da fuori attraverso la tua VPN.

Il nome del certificato compare nei registri pubblici dei certificati; il server resta
irraggiungibile da fuori. Senza HTTPS la web app funziona comunque in una scheda del
browser quando sei a casa.

**Fuori casa senza VPN.** Quando un telefono ha aperto l'app all'indirizzo HTTPS, lì la apre anche se il server non è
raggiungibile: gli allenamenti si registrano sul telefono e partono quando torni sulla rete di casa con l'app aperta. Il server
resta chiuso a internet. Senza il server mancano: salute, animazioni non tenute dal telefono, assistente.

**Spostare un telefono dall'indirizzo `http` a quello nuovo.** L'app tiene i dati sul telefono divisi per indirizzo, quindi fallo a casa:

1. Termina l'allenamento in corso, apri l'app e aspetta che **Impostazioni → Dati e copie** dica "Aggiornato", senza niente da inviare.
2. App Android o iPhone: nelle impostazioni dell'app, **Server**, cambia solo l'indirizzo e salva. Il token resta lo stesso.
   Nel browser: apri il nuovo indirizzo e collegalo con un codice, poi aggiungilo alla schermata Home.
3. Lascia l'app aperta un minuto, così scarica lo storico. Poi provala una volta in modalità aereo.

## Sicurezza

- Lascia la porta raggiungibile **solo dalla rete di casa**: non aprirla sul router.
- Per raggiungerlo da fuori usa una VPN (WireGuard, Tailscale) o un tunnel HTTPS
  (Cloudflare Tunnel, Tailscale Funnel), mai HTTP in chiaro su internet. Il token è
  comunque obbligatorio, ma senza HTTPS viaggia in chiaro.
- Se perdi il telefono, scollegalo subito da un altro dispositivo: **Impostazioni → Dispositivi**.
  L'elenco mostra anche l'ultimo uso di ciascuno: scollega quelli che non usa più nessuno.
- Finché non esiste il primo profilo, lo crea chi apre per primo la pagina. In casa sei tu; altrove imposta
  `LIFTTRACKER_SETUP_CODE`.

## Automazioni di casa

Con la variabile d'ambiente `LIFTTRACKER_WEBHOOK_URL` il server avvisa un altro sistema (per
esempio Home Assistant) quando inizia un allenamento o si usa il tapis roulant. Eventi, regole di
sicurezza ed esempio con una presa intelligente: [`docs/automations.md`](../docs/automations.md).

## Sviluppo e test su Windows (PowerShell)

Vedi la sezione corrispondente in [README.md](README.md): i comandi sono gli stessi.
