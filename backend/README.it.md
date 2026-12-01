# backend

Backend di liftTracker da installare in casa. La versione 0.1 conserva gli
**allenamenti e le registrazioni dei sensori** inviati dall'app, così hai una copia sul
tuo server per le analisi. API: [`docs/api.md`](../docs/api.md) (in inglese).
Sincronizzazione, dashboard web e server MCP arriveranno dopo.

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
   `revoke alice --label phone`, `list-users`. Su Synology senza SSH: apri il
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
       restart: unless-stopped
       user: "568:568"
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
5. Aggiornamento: **Apps → lifttracker → Update** quando proposto, oppure modifica
   l'app e salva per riscaricare `latest`. I dati restano nel dataset: includilo negli
   snapshot.

**Aggiornamento:** `docker compose pull && docker compose up -d` (Container Manager:
Progetto → Azione → Compila / Aggiorna immagine).

**Backup:** i dati sono nel volume Docker `lifttracker_lifttracker-data`. Includi nel
backup la cartella dei volumi Docker del NAS, oppure copiali fuori con
`docker compose cp backend:/data ./backup`.

## Sicurezza

- Lascia la porta raggiungibile **solo dalla rete di casa**: non aprirla sul router.
- Per raggiungerlo da fuori usa una VPN (WireGuard, Tailscale) o un tunnel HTTPS
  (Cloudflare Tunnel, Tailscale Funnel), mai HTTP in chiaro su internet. Il token è
  comunque obbligatorio, ma senza HTTPS viaggia in chiaro.
- Se perdi il telefono, revoca subito il suo token:
  `lifttracker-admin revoke <nome> --label phone`.

## Sviluppo e test su Windows (PowerShell)

Vedi la sezione corrispondente in [README.md](README.md): i comandi sono gli stessi.
