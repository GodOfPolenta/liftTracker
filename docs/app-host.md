# Web app inside the Android app

Contract version: **0.1** · Status: draft

The Android app shows the web app (`web/`, ADR 0015 and 0016) in a web view and gives
it what a browser page cannot do. The web app works the same in a browser, where the
host object below does not exist: everything here is optional for the page.

## Loading

- The web view loads `<server address>/` from the server configured in the app
  (More → Server). With no server configured the app says so instead.
- Only pages of that server are shown in the web view. A link to another origin opens
  in the browser. The host object is offered only to that origin's main frame.
- JavaScript and DOM storage are on (the web app keeps its data in IndexedDB). File
  access from the page is off.
- The file chooser works, for the history import.

## Host object

The app injects `window.LiftTrackerHost`. Every method takes and returns strings or
numbers only.

| Method | Meaning |
| --- | --- |
| `token()` | The token configured in the app, so the user does not type it again. The page uses it once, when it is not signed in |
| `restStart(endEpochMs, title, text)` | A rest is running and ends at `endEpochMs` (Unix time, ms). The app shows an ongoing notification with a countdown, `title` (the next exercise) and `text` (the next set), and at the end plays the notification sound and vibrates, also with the screen off or the app in the background. A new call replaces the previous rest |
| `restStop()` | No rest is running (the next set was ticked, the workout ended or was discarded). The app removes the notification and cancels the end signal |

The page calls `restStart` whenever the running rest or its planned length changes,
and `restStop` when the next set is ticked or the workout is finished or discarded.
Leaving the workout screen for another page of the web app does not stop the rest.
Inside the app the page keeps its countdown but does not ring: the app gives the one
end signal, whether the page is visible or not.

Tapping the notification brings the app back to the workout.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version: loading rules, token, rest notification |
