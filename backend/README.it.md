# backend

Backend di liftTracker da installare in casa: il punto unico per **allenamenti,
routine, attrezzatura della palestra e registrazioni dei sensori** (ADR 0015). API:
[`docs/api.md`](../docs/api.md) (in inglese). Espone anche un server MCP (sotto), così
un assistente AI può leggere i tuoi allenamenti e scrivere le routine. Dalla versione
0.4 lo stesso container serve anche la [web app](../web/README.it.md) su `/`: apri
`http://<indirizzo del server>:8000/` dal telefono o dal PC e incolla il tuo token.

- Un solo container Docker; i dati stanno in un volume Docker (database SQLite e file
  delle registrazioni).
- Ogni richiesta richiede un token personale, creato sul server e salvato solo come
  hash.
- Immagine: `ghcr.io/godofpolenta/lifttracker-backend` (amd64 e arm64), costruita dalla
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
4. Crea il tuo utente e il token per il telefono (al posto di `alice` metti il nome
   che vuoi):

   ```sh
   docker compose exec backend lifttracker-admin create-user alice
   ```

   Il token (`lt_…`) viene mostrato **una sola volta**: inseriscilo subito nelle
   impostazioni dell'app o salvalo in un password manager. Altri comandi:
   `create-token alice --label pc`, `revoke alice` (tutti i token) o
   `revoke alice --label phone`, `list-users`, `list-tokens alice` (etichette e ultimo uso
   di ciascuno). Su Synology senza SSH: apri il
   container → Terminale → Crea → `bash` ed esegui lo stesso comando senza
   `docker compose exec backend`.

### TrueNAS SCALE 24.10 o successivo

1. **Datasets → Add Dataset** sul tuo pool, nome `lifttracker`, preset *Apps*.
2. **Apps → Discover Apps → ⋮ (in alto a destra) → Install via YAML**, nome
   `lifttracker`, e incolla (al posto di `tank` metti il nome del tuo pool):

   ```yaml
   services:
     backend:
       image: ghcr.io/godofpolenta/lifttracker-backend:latest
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
4. **Apps → lifttracker → Workloads → Shell** (icona `>_`) ed esegui
   `lifttracker-admin create-user <nome>`; conserva il token stampato.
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
Progetto → Azione → Compila / Aggiorna immagine).

**Backup:** i dati sono nel volume Docker `lifttracker_lifttracker-data`. Includi nel
backup la cartella dei volumi Docker del NAS, oppure copiali fuori con
`docker compose cp backend:/data ./backup`.

## Server MCP (per Claude Code sul tuo PC)

Il backend espone anche un server [MCP](https://modelcontextprotocol.io) su `/mcp`
(contratto: [`docs/mcp.md`](../docs/mcp.md), in inglese). Un assistente AI può così
elencare i tuoi allenamenti, leggere serie e storico di un esercizio, decodificare le
registrazioni dei sensori e, dalla versione 0.3, cercare nel catalogo degli esercizi,
leggere l'attrezzatura della palestra e scrivere le routine. Una routine scritta
dall'assistente aspetta la tua approvazione, a meno che tu non attivi le modifiche
dirette nel profilo. Usa lo stesso tipo di token dell'app e vede solo i dati
dell'utente del token.

È pensato per restare nella rete di casa: ti colleghi da Claude Code su un PC di casa.
claude.ai e le sue app non raggiungono un indirizzo della LAN (le loro richieste
arrivano da internet), quindi per ora non sono coperti.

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

Per togliere l'accesso: `lifttracker-admin revoke <nome> --label claude-pc`.

Un assistente per due atleti: crea un token `--ai` per ciascun utente e registra il
server una volta per token con nomi diversi (`lifttracker-anna`, `lifttracker-bruno`).
L'assistente lavora così sui dati di entrambi dallo stesso PC, e il nome del server dice
di chi sono i dati che uno strumento tocca.

Con un token di questo tipo l'assistente legge tutto, propone le routine (le approvi tu
nell'app) e può correggere direttamente un allenamento registrato o l'attrezzatura
della palestra; ogni correzione è conservata con la copia precedente (`list_changes`),
così si può annullare.

Dalla versione 0.18 l'assistente ha anche ciò che serve a un coach: un quadro da cui
partire (settimane recenti, esercizi pronti per più carico, che cosa ancora non sa),
note che restano tra una conversazione e l'altra (obiettivi, limiti, decisioni),
commenti su un allenamento e piccole modifiche a una routine. In Claude Code le
richieste già pronte `weekly_review` e `next_block` compaiono tra i comandi `/` del
server.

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

## Sicurezza

- Lascia la porta raggiungibile **solo dalla rete di casa**: non aprirla sul router.
- Per raggiungerlo da fuori usa una VPN (WireGuard, Tailscale) o un tunnel HTTPS
  (Cloudflare Tunnel, Tailscale Funnel), mai HTTP in chiaro su internet. Il token è
  comunque obbligatorio, ma senza HTTPS viaggia in chiaro.
- Se perdi il telefono, revoca subito il suo token:
  `lifttracker-admin revoke <nome> --label phone`. `lifttracker-admin list-tokens <nome>`
  mostra le etichette e l'ultimo uso di ogni token: revoca quelli che non usa più nessuno.

## Automazioni di casa

Con la variabile d'ambiente `LIFTTRACKER_WEBHOOK_URL` il server avvisa un altro sistema (per
esempio Home Assistant) quando inizia un allenamento o si usa il tapis roulant. Eventi, regole di
sicurezza ed esempio con una presa intelligente: [`docs/automations.md`](../docs/automations.md).

## Sviluppo e test su Windows (PowerShell)

Vedi la sezione corrispondente in [README.md](README.md): i comandi sono gli stessi.
