# Web app inside the Android app

Contract version: **0.26** · Status: draft

The Android app shows the web app (`web/`, ADR 0015 and 0016) in a web view and gives
it what a browser page cannot do. The web app works the same in a browser, where the
host object below does not exist: everything here is optional for the page.

The iPhone app offers the same object to the same page; what differs is in `ios.md`.

## Loading

- The web view loads `<server address>/` from the server configured in the app
  (More → Server).
- With "only this phone" (`local-mode.md`) it loads the page the app carries, from the fixed address
  `https://lifttracker.localhost/` (`lifttracker-app://local/` on the iPhone). The app answers every request to that origin from its own files, with `404` for
  what it does not have, and nothing goes to the network. That origin then counts as the configured server
  everywhere in this document, except that `token()` is empty.
- With neither chosen the app asks which of the two, before anything else. An app without the page inside (built without
  it) only offers the server.
- Only pages of that server are shown in the web view. A link to another origin opens
  in the browser. The host object is offered only to that origin's main frame.
- JavaScript and DOM storage are on (the web app keeps its data in IndexedDB). File
  access from the page is off.
- The file chooser works, for the history import and the pictures of the chat. When the page asks only for pictures (`accept="image/*"`) the
  Android app shows the system's photo picker: previews of the phone's pictures and nothing else, more than one if the page says `multiple`.
  With `capture` too it opens the phone's camera at once. A page older than 0.15 never asks for it: with such a server the camera is not offered until the server is updated. A picture taken this way stays in a
  private temporary file of the app, not in the gallery, and the app deletes it the next time it starts.
- **Server out of reach** (away from home, without the VPN): the page opens all the same, from the files kept on the phone at the
  last visit, and works from its own data; what is recorded is sent when the server answers again. On Android the page's
  service worker does it, which needs a server with HTTPS; the iPhone app keeps a copy itself (`ios.md`). The error page with
  "Try again" is only for a server never opened on this phone, or on Android one without HTTPS.
  On Android the web view reports the failed request even when the service worker has opened the page, so the app shows the
  error only when the page is not there.
- **Android 17 and later** keep an app away from the home network until the person allows it ("Nearby devices"). The app
  asks only when the server's name leads to a private address, before it connects (pairing, server settings) or, with a
  server already configured, once the page is open; if the answer is yes the page loads again. For a public server and for the page inside the app it
  never asks. A refusal blocks nothing, since a VPN is not covered by the rule: when the server then does not answer, the
  message says why and opens the app's settings.
- The web view keeps its page for as long as the app lives. The page itself moves to a newer version of
  the server (ADR 0016): the app does not reload it.

## Host object

The app injects `window.LiftTrackerHost`. Every method takes and returns strings or
numbers only.

| Method | Meaning |
| --- | --- |
| `token()` | The token configured in the app, so the user does not type it again. The page reads it when it starts and when it is not signed in. If it belongs to someone else, because the app was connected again, the page changes person too, once everything of the one before is on the server |
| `restSince(startEpochMs)` | When the rest of the next `restStart` began (Unix time, ms): the page calls it right before every `restStart`, which uses it once. The app needs it to know how much of the rest is gone. Without it, or with a time that is not before the end, the rest begins at the `restStart` |
| `restStart(endEpochMs, title, text)` | A rest is running and ends at `endEpochMs` (Unix time, ms). The app shows an ongoing notification with a countdown and a bar that empties, `title` (the next exercise) and `text` (the next set), and at the end plays the notification sound and vibrates, also with the screen off or the app in the background. A new call replaces the previous rest |
| `restStop()` | No rest is running (the next set was ticked, the workout ended or was discarded). The app removes the notification and cancels the end signal |
| `restBeep(on)` | `"yes"`: at the end of a rest the phone beeps even on vibrate or silent ("The beep" below). Any other text, or never called: only the notification of `restStart`. The page calls it when it starts and when the choice (`rest_beep_phone` of the profile) changes; the app keeps the last one, also while it is closed. Having this method also says that the watch app made with this one knows `rest_beep` (`watch-protocol.md`): only then does the page offer the two choices |
| `watchPublish(json)` | The snapshot of the workout in progress for the watch (`watch-protocol.md`), whenever it changes, and one with `workout: null` when there is none. Kept in memory until the next one |
| `watchRoutines(json)` | The routines ready to start on the watch (`watch-protocol.md`, "Routines on the watch"), when the page starts and whenever they change. Kept in memory until the next one, and sent only while no workout is in progress. An older app does not have it: the watch then starts nothing |
| `treadmillOpen(workoutId, setId)` | Opens the app's treadmill screen (`treadmill.md`) for a set of the workout in progress |
| `machineOpen(workoutId, setId, kind)` | The same for the machine of `kind` (`cardio-machines.md`), the treadmill included. The result and the other `treadmill…` methods are the same for every machine. An older app does not have it |
| `treadmillTake()` | The result of the last session saved after `treadmillOpen`, once: the next call returns an empty string. JSON: `{"workout", "set", "session", "duration_s", "distance_m", "ended_at"}`; `distance_m` may be null |
| `treadmillRecording()` | The set the running treadmill session belongs to, as JSON `{"workout", "set", "started_ms"}`; an empty string when none is running or it belongs to no set. `started_ms` is when the session began (Unix time, ms); an older app does not have it |
| `treadmillDone(workoutId, setId)` | The set was ticked by hand. If the running session belongs to it, the app ends everything 5 s later (`treadmill.md`, "One press to end"); otherwise nothing happens |
| `treadmillUndone(workoutId, setId)` | The set was unticked: within those 5 s the session goes on |
| `ownTabs()` | The page shows its own tabs and a way to the app's settings. The app then hides its bottom bar, so there is only one, until another page is loaded or loading fails |
| `units(system)` | `metric` or `imperial`: what the person reads (`unit_system` of the profile). The page calls it when it starts and when the choice changes. The app keeps the last one, also while it is closed, and shows distances, speeds and climbs of its treadmill screens in it (km, km/h, m, or miles, mph, feet). What it stores and sends stays in SI units. Never called, or any other text: metric |
| `saveFile(name, json)` | Opens the system's page to save a file, with that name proposed. The app then calls `window.LiftTrackerFiles.saved(result)` with `"saved"`, `"closed"` (the person chose no file) or `"failed"` (the file is missing or incomplete). It answers also when Android closed and reopened the app meanwhile. One file at a time: a new call replaces the one before, which is answered `"closed"` |
| `copyKeep(json)` | Only from the page inside the app. The app writes the text to one private file of its own, whole or not at all, in place of the one before. The page calls it a few seconds after its data change |
| `copyRead()` | Only for the page inside the app. The text last kept, or an empty string |
| `shareText(text)` | Opens the system's list of apps to send a text to, here the link of a routine or the text for one's own AI. The page does not learn which one was chosen, or that none was. Text over 64 KB is ignored |
| `listen(language)` | Opens the system's page that turns speech into text, for a language such as `it-IT`. The app then calls `window.LiftTrackerVoice.heard(result, text)`: `"heard"` with the words, `"closed"` with an empty text (the person said nothing or went back) or `"missing"` with an empty text (the phone has nothing that understands speech). Nothing is called if the system closed the app meanwhile, so the page must not wait for it. The app itself never records and needs no permission for the microphone. One at a time: a call while that page is open is ignored. Only in the Android app; without it the page uses the browser's own, or the microphone of the keyboard (`assistant.md`) |
| `camera()` | `"yes"` when an `<input type="file" accept="image/*" capture>` opens the camera, so the page can offer the camera and the pictures as two choices. An empty string when the phone has no camera app. Only in the Android app from 0.15; without it one file input is enough, because the browser or the app offers both |
| `unsent(count)` | How many changes the page has not sent to the server yet, the workout in progress and those the server refused included. The page calls it when it starts and whenever the number changes. The app keeps the last one, also while it is closed, and asks before the server is removed or its address changes, because the page keeps its data by address (scheme, name and port): those changes would stay behind under the old one. Older pages never call it: nothing is asked |
| `settingsOpen()` | Opens the app's own settings, all on one page: watch, server, treadmill, phone health data, profiles, sensors. Back returns to the page. Pages that know `settingsSubjects` do not call it |
| `settingsSubjects()` | The subjects of the app's settings that the page can put among its own, as ids with a space between: `watch machines health app`. Always the same for a version of the app, and without a name or a state: the page has the names, in the language of the profile. The page ignores an id it does not know. An empty string or no such method: the page shows one line that calls `settingsOpen` |
| `settingsShow(subject)` | Opens that subject directly; Back returns to the page. `watch`: only the choices about watches. `machines`: the screen of the cardio machines, opened by hand, so for no set of a workout. `health`: the phone's health data. `app`: what is left, the version of the app, the test mode (with the pages used for testing while it is on) and, on Android, profiles and old workouts. The server is not there: it has `serverOpen`. Any other text opens the whole page of `settingsOpen` |
| `phoneState()` | Only answers a server's page. `""`: this app has no page inside; `"empty"`: nothing on this phone is waiting to go to a server; `"data"`: the copy kept of the phone's page has workouts, routines, gyms, exercises or weights not yet marked as moved |
| `phoneAsk(name, again)` | "Moving to a server", below. `name` is the person of the page; `again` is `"yes"` when the person asked for it in the settings, else empty |
| `copyTaken()` | Every document of the copy is on the server: the app marks the phone's data as moved |
| `leaveServer(json, complete)` | "Leaving a server", below. `json` is a backup file (`local-mode.md`); `complete` is `"yes"` when it was made right after a sync that worked, else empty |
| `handRead()` | Only for the page inside the app: `{"replace": bool, "backup": {…}}` left by `leaveServer`, or an empty string |
| `handDone()` | Only for the page inside the app: what `handRead` gave is stored. The app deletes it |
| `serverOpen()` | Opens the app's server screen, where the address and the code are typed. The page inside the app calls it from its first page and from its settings; once connected, the app shows the server's page. A server's page may call it from its settings to show the address in use. Back returns to the page |

The page calls `restStart` whenever the running rest or its planned length changes,
and `restStop` when the next set is ticked or the workout is finished or discarded.
Leaving the workout screen for another page of the web app does not stop the rest.
Inside the app the page keeps its countdown but does not ring: the app gives the one
end signal, whether the page is visible or not.

### The beep

For a phone kept on vibrate, where the sound of a notification is not heard. Android only.

- The app plays two short tones itself, as an alarm (`USAGE_ALARM`): with the volume of the alarms, also on vibrate or silent.
  Do Not Disturb lets it through if it lets alarms through.
- The notification comes and vibrates as without the beep, but without its own sound, so there are never two.
- The sound is not left to the notification: some phones mute a notification on vibrate even when its channel is an alarm.
- Android 17 silences an app in the background that has no foreground service, so one runs for the second of the beep, with the
  notification of the end of the rest as its own. If the system refuses it, the notification with its sound comes instead.
- `restStop` during the beep ends it.

## Links that open the app

`lifttracker://routine/<data>` opens the page at `#/routine/<data>` (`shared-routine.md`): the routine someone shared, to look at
before it is added. The public page offers it with "Open in the liftTracker app".
`lifttracker://coach/<code>-<server>` opens `#/coach/<code>-<server>`: the invitation of a coach (`api.md`, "Groups"), to read before accepting.
`lifttracker://join/<data>` opens `#/join/<data>`: the gym of an invitation (`api.md`, "Invitations"), for who already keeps their workouts in the app.

- Anyone can make such a link, so the app checks the form and nothing else happens by itself: the kind is one of the list,
  `routine`, `coach` and `join`, and `data` has 8 to 60000 characters among `A-Z a-z 0-9 _ -`. Anything else is ignored. The page reads the
  data again with care, and saves nothing until the person says so.
- It opens in the page the app shows, a server's or the one inside the app: a routine is the same everywhere. It takes the
  place of the app's own screens, and of the page being shown only as a tap on a link would: the page is not loaded again and a workout goes on.
- Before the page is ready, or before the person has chosen between a server and "only this phone", the app keeps the last
  link and opens it as soon as the page is there. It is kept in memory: closing the app forgets it.
- An invitation belongs to one server and carries its address: when the server of the app does not know the code and has another
  address, the page says so. Any later kind that belongs to one server does the same.

## Moving between the phone and a server

The page inside the app and the page of each server cannot read each other's data (different origins), so the app carries them.
Both ways the app asks, in a dialog of its own that names the server: a server's page never reads the phone's data, and never
ends its own connection, without that answer. The app calls `window.LiftTrackerPhone` in the page, if it exists.

**Moving to a server.** After its first sync that worked, signed in with the token of the app and as oneself, the page of a
server looks at `phoneState()` and with `"data"` calls `phoneAsk`.

- The app asks how many workouts and routines to upload, to which server, in whose profile. It asks by itself once for each connection: after
  a "not now" only `again` opens the question.
  When it has nothing to ask it answers "no".
- It then calls `LiftTrackerPhone.answered("yes")` or `answered("no")`. After a yes `copyRead()` gives that page the copy, until the page is loaded again.
- The page adds the documents as with a backup file, except that what was deleted on the server stays deleted, a gym known there keeps its sharing, and
  someone else's gym is left alone. It remembers, in the same transaction, that it is moving. When nothing is pending or refused, also after a
  restart, it calls `copyTaken()`.
- Nothing of the phone's page is deleted, except the animations it had downloaded: when a server is connected while that page is
  loaded the app calls `LiftTrackerPhone.leaving()`, best effort.

The app forgets "asked" and "moved" when the server's address or token changes and when the server is removed. `copyKeep`, which means that the
phone's data changed, makes them not moved.

**Leaving a server.** The page does not offer it with a workout or a treadmill session in progress. It syncs, puts together the backup, body
weights of the server included, and calls `leaveServer`. The app asks; with a text of its own when `complete` is empty or `unsent` is not 0.

- No: `LiftTrackerPhone.left("closed")`; also when another question is open. A `json` that is no object, or a file of an earlier
  leave not yet read: `left("failed")`.
- Yes: the app writes the file, whole, and only then forgets the server, chooses "only this phone" and shows the page inside. If the file cannot be written, nothing
  changes and it calls `left("failed")`. The file counts only once the server is forgotten: one of a leave cut short is never given to the page. The device stays in the server's list, where it can be removed.
- `replace` is true when the phone's data had been moved to this server and `complete` is `"yes"`: what is missing in the file was then deleted on
  the server. Otherwise the file is added to what is on the phone, and nothing is lost.
- The page inside reads `handRead()` before it shows anything, stores everything in one transaction, hands over a new `copyKeep` and calls `handDone()`. Until
  then the file stays, and the next start tries again. With a workout in progress there it adds even if `replace` is true.

An older page does not know these methods and never asks; an older app does not have them and the page hides its rows. The backup file works in every case.
"Remove server" on the app's server screen stays for a page that does not open: it goes back to the phone's data as they were.

## Calls into the page

When the watch sends events, the app calls `window.LiftTrackerWatch.receive(json)` with
the message as a string (`watch-protocol.md`), only on a page of the configured server.
The page answers by publishing a new snapshot. Without a page, or if the function does
not exist, the message is dropped: the watch sends it again after the next snapshot.

While the watch option is on and a workout is in progress the app keeps a foreground
service, so the page goes on working with the screen off.

## Treadmill

When the user saves a session recorded after `treadmillOpen`, the app keeps the result for
`treadmillTake`, goes back to the page and calls `window.LiftTrackerTreadmill.changed()` if
it exists. It also calls it whenever the answer of `treadmillRecording` changes: a session for a set starts, ends or is
discarded. The page calls `treadmillTake` then, and once when it starts, and publishes the snapshot for the watch again if
the set being recorded is another (`watch-protocol.md`, `recording`). It fills in
the set with duration, distance and `cardio_session_id` and ticks it. A session
discarded, or recorded without `treadmillOpen`, gives no result.

The page calls `treadmillDone` and `treadmillUndone` for what the user does on the page only; events of the
watch are read by the app itself. Before it finishes a workout it asks `treadmillRecording`, and a set of
that workout is ticked and reported with `treadmillDone` first, so finishing does not drop it. The result
arrives later and is written into the finished workout.

## One set of tabs

With a server configured the web app is the whole interface: training, routines, history and
progress are its pages, in the look of `design.md`. The page calls `ownTabs` once the user is
signed in. Its settings page has a row that calls `settingsOpen`. An older page never calls
`ownTabs`, and an older app does not have it: in both cases the app keeps its bottom bar and the row
is not shown. With no server configured the app shows its own pages, as before.

## Notification

The bar shows the part of the rest that is left, like the edge of the watch: full when the rest begins, empty at its
end. The time and the bar go on with the page in the background and the screen off and on again. Nothing wakes the
phone to redraw the bar: it is right again as soon as the screen is on. Swiped away by the user, the notification does
not come back until the page reports a rest again; the end signal still comes.

Tapping the notification brings the app back to the workout.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version: loading rules, token, rest notification |
| 0.2 | Workout on the watch: `watchPublish`, `LiftTrackerWatch.receive` |
| 0.3 | Treadmill for a set: `treadmillOpen`, `treadmillTake`, `LiftTrackerTreadmill.changed` |
| 0.4 | One set of tabs: `ownTabs`, `settingsOpen` |
| 0.5 | One press ends a treadmill session: `treadmillRecording`, `treadmillDone`, `treadmillUndone` |
| 0.6 | `token` is read at every start: the page follows the person the app is connected as |
| 0.7 | `restSince`: the rest notification has a bar that empties |
| 0.8 | `units`: the treadmill screens follow the choice between metric and imperial |
| 0.9 | `machineOpen`: other cardio machines |
| 0.10 | The page inside the app, for use without a server; `saveFile` |
| 0.11 | The iPhone app carries the page too; `copyKeep`, `copyRead` |
| 0.12 | `LiftTrackerTreadmill.changed` is also called when the set being recorded changes |
| 0.13 | `listen`: speech into text for the assistant |
| 0.14 | The file chooser offers the camera and several pictures |
| 0.15 | `camera`; pictures are chosen in the system's photo picker, and `capture` opens the camera |
| 0.16 | The page opens with the server out of reach; `unsent` |
| 0.17 | Android 17: the permission for a server on the home network |
| 0.18 | Android: the page kept on the phone is no longer covered by the error page |
| 0.19 | `serverOpen`: from the page inside the app straight to the server screen |
| 0.20 | The page has the subjects of the app's settings among its own: `settingsSubjects`, `settingsShow` |
| 0.21 | Moving between the phone and a server: `phoneState`, `phoneAsk`, `copyTaken`, `leaveServer`, `handRead`, `handDone`, `LiftTrackerPhone` |
| 0.22 | `restBeep`: a beep at the end of a rest also on vibrate or silent |
| 0.23 | `shareText`; links that open the app on a shared routine |
| 0.24 | The pages used for testing moved from `watch` to `app`, only with test mode on |
| 0.25 | `watchRoutines`; the app also connects to the watch while it is on the screen without a workout |
| 0.26 | `started_ms` in `treadmillRecording`; the app adds the distance covered to the snapshot for the watch |
| 0.27 | Links `lifttracker://join/<data>` |
