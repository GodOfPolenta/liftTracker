# Getting started

*[Leggi in italiano](getting-started.it.md)*

For who has never installed anything like this. It takes about fifteen minutes, and no account anywhere.

**Only curious?** The [demo](https://polentalabs.github.io/liftTracker/) is the real app with invented data. It
runs in your browser, sends nothing and starts again each time you open it.

## Without a server: one minute

If you train on your own and one device is enough, open the
[app without a server](https://polentalabs.github.io/liftTracker/app/) on your phone and tap **Begin**. Workouts, routines
and progress stay on that device. On an iPhone add it to the Home Screen first: Share, then Add to Home Screen. Now and then
save a backup from Settings: the data are nowhere else.

With a server you also have several people, the same data on every device, health data and your AI assistant. You
can move later: the backup file loads there. The rest of this guide is about the server.

## What you need for the server

- **A computer that stays on while you train**: a NAS that runs Docker, a small home server, or your own Windows PC.
  It holds your data: there is no liftTracker company or cloud.
- **A phone** on the same Wi-Fi. Android and iPhone both work.

Nothing of the gym is required: watch, treadmill and sensors are optional.

## 1. Install the server

Choose one.

### On a Windows PC

1. Open **PowerShell** (Start menu, type `powershell`) and install Docker Desktop:

   ```powershell
   winget install Docker.DockerDesktop
   ```

2. Restart the PC if it asks, open **Docker Desktop** once and wait until it says that the engine is running.
3. In PowerShell again:

   ```powershell
   mkdir $HOME\lifttracker; cd $HOME\lifttracker
   curl.exe -LO https://raw.githubusercontent.com/PolentaLabs/liftTracker/main/backend/compose.yaml
   docker compose up -d
   ```

   If Windows asks whether Docker may use the network, allow it on **private** networks.
4. Find the address of the PC: `ipconfig` shows it beside **IPv4 Address**, for example `192.168.1.20`.

In Docker Desktop → Settings → General, turn on starting Docker when you sign in. The phone finds the server only
while the PC is on.

### On a NAS

Follow the install steps of the [backend README](../backend/README.md#install-on-a-nas-or-any-docker-host): it
covers Synology, TrueNAS and any computer with Docker. Then come back here.

## 2. Create your profile

On the PC open `http://<address>:8000/`, with the address of the PC or NAS (for example `http://192.168.1.20:8000/`).
Use that address and not `localhost`, so that the QR codes work on the phone too.

Write your name and tap **Begin**. That is all: you are in, and you are the administrator, the one who can add people.

## 3. Connect your phone

1. On the PC: **Settings → Devices → Connect a device**. A QR code appears.
2. Point the phone's camera at it and open the link.
3. **Android**: tap **Open in the app** and confirm. If you do not have the app, the button opens the
   [download page](https://github.com/PolentaLabs/liftTracker/releases): take the `.apk` file without `wear` in its
   name, install it, then scan the code again. You can also tap **Use it in the browser** and never install it.
4. **iPhone**: with the liftTracker app installed, tap **Open in the app** and confirm. Without it, tap
   **Share → Add to Home Screen**, open liftTracker from the Home Screen and type the code written on the page.

A code works once, for ten minutes. If it has expired, ask for another one.

## 4. Before the first workout

After your profile is created the app suggests these. You can skip all of them.

- **Describe your gym**: bars, plates and dumbbells. The app then proposes only loads you can put together.
- **Write a routine**: the exercises you do, with sets and repetitions.
- **Bring in your history** from the CSV file of another app, in **Settings → Data and copies**.

Then tap **Train**, choose a routine and tick each set when you finish it.

## 5. Other people, groups and a coach

In **Settings → People on this server**, tap **Create an invitation**. For one person, send them the link: it works once, for 7 days.
For several, for example in a gym, print the sign with the QR code. You choose whether the invitation also gives the equipment of a gym and a group. Whoever opens it reads what they receive and accepts. Everyone has their own workouts and sees only those. To use the same gym, open it and turn
on sharing: the others can use it as it is or make a copy to change, unless you let them change yours too.
For someone registered here but in no group with you, **Share a copy with a QR code** on the same page. At the bottom of it, **Pass it to another owner** hands over a shared gym.

One server can hold several **groups** that know nothing of each other, for example the family and some friends. Make
them on the same page; a person can be in more than one, and a gym can be shared with the groups you choose.

Nobody sees anyone else until they say so, in the tab **People**, which appears once the server has more than one person:

- **Friends** in the same group who both turn on sharing see each other's workouts and routines. Never weight or health
  data. Each person chooses whether friends see heart rate, routine notes and session notes; the last are off at first.
- **A coach** is the person you choose for a group, or anyone who invites someone in **People → Coach someone**, with a QR code or a link. Whoever accepts lets the coach see workouts and health data, write
  routines and leave comments, also with the help of an AI assistant. They can stop at any time.

Everyone can connect their own AI assistant in **Settings → AI assistant**.

## Keeping it well

- **Updating:** on Windows, `cd $HOME\lifttracker; docker compose pull; docker compose up -d`. For a NAS see the
  backend README.
- **Backup:** `docker compose cp backend:/data ./backup` copies everything into the folder `backup`. Keep a copy on
  another disk.
- **Lost phone:** disconnect it from **Settings → Devices**.
- **Your data:** **Settings → Data and copies** makes a ZIP file with everything the server holds about you. From there a
  person can also delete their own profile; whoever manages the server can delete another person from **People on
  this server**. Your backups keep the deleted data until you delete them too.
- **Away from home:** the page needs the server. To install it as an app that also works with no network, and to
  reach it safely from outside, see "HTTPS" in the [backend README](../backend/README.md). Never open the port on
  your router.

## If something does not work

| What you see | What to do |
| --- | --- |
| The page does not open on the PC | Docker Desktop must be running; `docker compose ps` must show `running` |
| It opens on the PC but not on the phone | Same Wi-Fi, not the guest one; use the PC's address, not `localhost`; allow Docker in the Windows firewall on private networks |
| "This code is wrong, already used or expired" | Ask for a new one: each code works once |
| The app does not open from the QR code | Install the latest version, or type the address and the code in its server settings |
| No connected device is left | Create a token from the command line: see the [backend README](../backend/README.md) |

Something else? [Open an issue](https://github.com/PolentaLabs/liftTracker/issues/new/choose).
