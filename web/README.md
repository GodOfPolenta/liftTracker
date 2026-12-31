# web

The liftTracker web app: routines, the live workout with the time of every set, history
and the gym's equipment, in a browser on Android, iPhone or a PC. It is served by the
[backend](../backend/) from the same container and port, works with no network once
opened, and can be installed to the home screen. Decisions: ADR 0015 and ADR 0016 in
[`docs/adr/`](../docs/adr/).

Italian: [README.it.md](README.it.md).

**Train** shows the week, the routine whose turn it is (the one done longest ago) and the
others. A routine and a workout have the part of the body they train most as their icon,
coloured by the sets each muscle gets; a cardio session or a workout of one exercise has
the picture of that exercise. **History** lists weights and cardio together, week by week,
and **Progress** has the calendar of the year, how regular the training is, how much stronger you are than some time ago, the week's muscles, the trends, each exercise with the load held for three sets, and the health data the phone sends (steps, sleep, body mass). The app follows the
light or dark theme of the device.

Phone and PC run the same app: on a wide screen the tabs move to the left, pages use two
columns and the picture of an exercise stands beside its sets. If the server ships two
styles of exercise animations, **Settings → Exercise pictures** lets you choose one. The language, Italian or English, is under Language and units.

A workout is one page with all its exercises folded: the one in progress is open, the
next one opens by itself, and a tap opens or closes any of them.

During a workout the bar at the bottom shows the rest that is running and the set to
do next, with one button to tick it. Warm-up sets are aimed at the working load,
a correction to a set follows down the sets still to do, a superset alternates its
exercises and rests after each round (and between them, if the routine says so), and finished exercises fold away. Inside the Android app, sets can
also be confirmed from a Wear OS watch (see [`android/README.md`](../android/README.md)),
which records the heart rate too: **History** shows it per exercise, per rest and over time.

After a workout its page asks how it went: reps left after the last set of each exercise,
energy, pain, anything else. Every answer is optional. The comments of an assistant
connected through MCP appear on the same page, and **Settings → AI assistant** holds the notes it
keeps about you, which you can correct or delete.

Where the server has its own assistant, **Routines → Ask the assistant** opens a chat, by typing or by voice
([`backend/README.md`](../backend/README.md), "Assistant inside the app").

## Use it

1. Install or update the backend (version 0.4 or later): see
   [`backend/README.md`](../backend/README.md).
2. Open `http://<server address>:8000/`. On a new server it asks your name and creates the first profile;
   on any other it asks for the code shown by a device already connected (**Settings → Devices →
   Connect a device**).
3. In **Settings** (the icon at the top right of **Train**), under **Gym and rest**, enter your bars, plates and dumbbells once. People
   on the same server can share one gym.
4. Create a routine, or let your assistant write it through the MCP server: its
   proposals appear under **Routines**, where you approve or reject them.
5. **Train → pick a routine.** Tick each set when you finish it. The app stores when,
   so the workout page later shows where the time went.

**Installing and working offline need HTTPS.** Over plain `http://` on the home
network the app works in a browser tab while the server is reachable. To install it
and use it with no network, put the backend behind HTTPS (see "HTTPS" in the backend
README).

After an update of the server the app moves to the new version by itself, on the home
page or on the list of routines, never during a workout.

On iPhone and iPad: open the address in Safari, then Share → Add to Home Screen.
Vibration is not available there and the rest timer only rings while the app is on
screen.

## Bring in your history from another app

Export your workouts from the other app as a CSV file (one row per set), then in the
web app open **Settings** (the icon at the top right of **Train**), go to **Data and copies**, **Import a history** and choose the file. You first see what
would be imported (workouts, period, exercises not found in the catalog) and nothing
is stored until you confirm. Workouts you already have are skipped, so the same file
can be sent twice without duplicates. The backend must be version 0.5 or later; the
format is in [`docs/api.md`](../docs/api.md) ("Import").

## Exercise pictures

Each exercise shows an icon from `public/exercise-icons/` (this project's own renders of a
MakeHuman body, CC0; the icons are AGPL), else the muscle figure with its muscles. `exercise-icons/drawn/` holds the same icons for who picks
the drawn figure in **Settings**, taken from the drawn animations of
[exercise-animations](https://github.com/PolentaLabs/exercise-animations) (AGPL).
`exercise-icons/woman/` holds them with the woman, from the same place.
`src/lib/art.ts` says which picture belongs
to which exercise; to add pictures or use another set, change the files and its table. Photos or clips installed on the server (`docs/api.md`, "Exercise media")
take precedence over the icon, which stands in their place until they are loaded.

## Muscle map

A finished workout and each week under **History** and **Progress** show the front and the back of
the body, with every muscle coloured by the sets it got (`docs/stats.md`: 1 per
primary muscle, 0.5 per secondary one). The figure in
`src/assets/figure-*.webp` is this project's own render (AGPL) of a MakeHuman body (CC0);
beside each side, `figure-*-map.png` holds the number of the muscle of every pixel, and
`src/lib/paint.ts` colours it. Arrows go back through the weeks. The settings offer the drawn
figure (`body-*.svg`) instead. `src/lib/muscles.ts` says which parts of the figure
each catalog muscle colours. `src/lib/focus.ts` picks the side of the figure used as the
icon of a routine or a workout.

## Look

Black and white, so that colour always means something: red-orange for worked muscles and
data, green for a set that is done. The colours of both themes are the variables at the top
of `src/styles.css`. Pictures of exercises sit on a light panel in both themes. The font is
[Barlow](https://github.com/jpt/barlow) by Jeremy Tribby, under the SIL Open Font License
(`src/assets/fonts/barlow-OFL.txt`), bundled with the app. Icons are drawn in `src/ui.tsx`.

## Develop on Windows (PowerShell)

1. Install Node.js 26 LTS: `winget install OpenJS.NodeJS.LTS`, then open a new
   PowerShell.
2. From this folder:

   ```powershell
   npm install
   npm test          # unit tests of src/lib
   npm run typecheck
   npm run dev       # http://localhost:5173, calls to /api go to a backend on port 8000
   npm run build     # static files in dist/
   ```

3. To try the built app with a local backend, from `backend/`:

   ```powershell
   $env:LIFTTRACKER_DATA_DIR = "$PWD\data"
   $env:LIFTTRACKER_WEB_DIR = "$PWD\..\web\dist"
   uv run uvicorn lifttracker_backend.main:app --port 8000
   ```

## Without a server

`npm run build:local` builds the app that keeps everything on the device, for a static site: contract in
[`docs/local-mode.md`](../docs/local-mode.md), decision in ADR 0027. `src/local/server.ts` answers the requests of the pages, with the
rules of the statistics in `src/lib/stats.ts`, `strength.ts` and `held.ts`. `src/lib/stats-examples.json` comes from
the backend: after a change to a rule write it again with `uv run python tests/stats_examples.py` from `backend/`.
To try it on your PC:

```powershell
npm run build:local
npx vite preview --mode serverless --outDir dist-local   # http://localhost:4173
```

There the exercises show their icons: the animations come from `../animations/`, or from the address in
`$env:ANIMATIONS_URL` when it is built. `.github/workflows/demo.yml` publishes the app beside the demo, in `app/`.

**Settings → Data and copies → Backup** saves a file. The app on a server loads the same file, and that is how to move there. A backup saved on a server goes the other way, to the app without one.

## Public demo

`npm run build:demo` builds the same app with no server behind it: `demo/demo.ts` answers its requests in the page
and `demo/idb.ts` keeps its data in memory, so every visit starts again. The data are invented by `demo/seed.py`,
in Italian and English, and moved so that they always end today. `.github/workflows/demo.yml` builds it and
publishes it on GitHub Pages from `main`. To see it on your PC, from `backend/`, with the
[exercise-animations](https://github.com/PolentaLabs/exercise-animations) repository cloned beside this one:

```powershell
cd ..\web; npm run build:demo; cd ..\backend
uv run python ..\web\demo\seed.py it ..\..\exercise-animations\animations ..\web\dist-demo
uv run python ..\web\demo\seed.py en ..\..\exercise-animations\animations ..\web\dist-demo
uv run python -m http.server 8080 --directory ..\web\dist-demo   # http://localhost:8080
```

## Walk through the app

`npm run walk` opens every page of the built demo in Chrome, on the size of a phone and of a PC, and tries the way back: what it looks for is in
[`docs/checks.md`](../docs/checks.md). `npm run screens` saves pictures of the pages in `walk/screens/`, for who reviews them. Both need Google
Chrome installed, or another Chromium at `$env:CHROME_PATH`, and the demo built as above. From this folder:

```powershell
npm run walk
npm run screens -- /history /more/training   # only these pages; --en for English
```

## Layout

| Path | Content |
| --- | --- |
| `src/lib/` | Pure logic with a unit test beside each file: plate maths, the workout in progress, timings, routine editing, sync decisions, search, strings |
| `src/lib/store.ts`, `idb.ts`, `api.ts` | State, IndexedDB and the only code that talks to the backend |
| `src/views/` | One file per screen |
| `src/lib/update.ts` | Moves an open page to the version the server has now |
| `src/lib/pairing.ts`, `qr.ts` | Connecting a device with a code, and the QR code that shows it |
| `src/local/` | What a server would answer, for the app without one |
| `walk/` | Every page and the way back, tried in a browser |
| `demo/` | The public demo: invented data and the answers of the server |
| `src/sw.template.js` | Service worker; the build fills in the list of files |

Rules: no UI string outside `src/lib/messages.ts` (Italian and English), nothing that
decides what is stored outside `src/lib/`, no third-party scripts, and no new runtime
dependency without a reason in the PR.
