# Look and behaviour

One look and one way of doing things on every screen: web app on a phone, web app on a PC,
Android app, watch. This document is the reference; when a screen and this document differ, one of
the two is changed in the same PR. Values are implemented in `web/src/styles.css` (`:root`),
`android/app/.../ui/theme/`, `android/wear/.../WearTheme.kt` and `ios/Shared/Theme.swift`.

## Principles

1. **Black on white, or white on black.** The interface has no brand colour. Red-orange is only for
   muscles that worked and for data drawn from them, green only for a set that is done.
2. **The next action is the largest thing on the screen**: one black (or white) button, always in
   the same place, at the bottom.
3. **Words before symbols.** An icon alone is allowed for back, close, add, remove, check, settings,
   play on a picture, and the camera and microphone beside a message.
4. **Nothing explained twice.** No hint repeated under every row, no text that says what a button
   already says.
5. **Same data, less of it.** A smaller screen shows fewer things, never different ones: names, order,
   units and colours stay the same.

## Colours

| Role | Light | Dark | Used for |
| --- | --- | --- | --- |
| background | `#ffffff` | `#121315` | Page. On the watch always `#000000` |
| panel | `#eef0f2` | `#212428` | Buttons, fields, cards |
| line | `#dfe2e6` | `#30343a` | Separators |
| text | `#15171a` | `#f3f4f5` | Text, icons |
| muted | `#5d636b` | `#a3a9b1` | Secondary text |
| action | `#15171a` on it `#ffffff` | `#f3f4f5` on it `#121315` | The main button, a chosen filter |
| accent | `#e2321a` | `#f0432a` | Worked muscles, lines of a chart |
| heat 1 to 4 | `#ee9f80` `#e5654a` `#c92e16` `#841a0c` | `#74382b` `#a8402c` `#e2553a` `#ff9d84` | Days of the calendar, from little to much; no training is panel |
| accent text | `#c22a14` | `#ff7a60` | A new record, rest that is over |
| ok | `#177a4c` | `#4cc38a` | Tick of a set that is done |
| warm | `#8a5a00` | `#e0b341` | Warm-up sets, rest longer than planned |
| danger | `#b3261e` | `#ff8a80` | Text of a button that deletes, errors. Filled only for the button that confirms a loss in a question, and for "Stop" while something records or a belt moves |
| stage | `#eef0f2` | `#eef0f2` | Behind exercise pictures, light in both themes |

The theme follows the system. No dynamic (wallpaper) colours on Android. Text reaches a contrast of
4.5:1, controls and states 3:1. Colour is never the only sign: a done set also has its tick.

## Type

Barlow for text (400, 600, 700) and Barlow Semi Condensed 700 for titles and large numbers, both under
the SIL Open Font License. Digits that change or are read in columns are tabular.

| Role | Size |
| --- | --- |
| Page title | 30, or 24 with a back arrow, Semi Condensed 700 |
| Number being edited | 37, Semi Condensed 700 |
| Result (duration, volume) | 28, Semi Condensed 700, its label below in 14 muted |
| Exercise name | 21, Semi Condensed 700 |
| Section title | 17, 700 |
| Text | 16 |
| Secondary text | 14, muted |

Sizes are `px` at default settings on the web (`rem` in the code) and `sp` on Android. They grow with
the text size chosen in the system.

## Shapes and spacing

- Page margin 20; 12 between blocks.
- On a page every line starts at the margin, those of an open exercise too. Only the frame of the current set is wider.
- A count says "1 set", never "1 sets".
- Corners: 14 for buttons, fields and tiles; 16 to 18 for the main button; 20 for panels and for the
  frame of the current set; 24 for the large card of the home page.
- Whatever can be tapped is at least 44 high (48 on Android and on the watch); the main button is 56
  to 60 and as wide as the page.
- A line of fields says once above it what they are ("kg", "Reps from", "to"): a field that is filled no longer says it.
- A code to type has one look everywhere: large, centred, capitals, `ABCD-EFGH` until it is typed, the main button under it.
- The enter key of a field with nothing to send closes the keyboard.
- The title of a page with a back arrow takes two lines when it needs them. On a wide page its buttons end where the column does.
- No shadows and no borders on buttons. A 2-wide frame in the text colour marks the current set.
- Icons are strokes 2 wide with round ends, 24 in size.

## Layout

| Width | Layout |
| --- | --- |
| Up to 679 | One column. Four tabs at the bottom: Train, Routines, History, Progress, and a fifth, People, for who has people around (below). Settings behind an icon |
| 680 to 899 | The same, 640 wide, panels with rounded corners |
| From 900 | Tabs in a column on the left, two columns, the animation of an exercise beside its sets, the button under them |
| Watch | One set per screen, everything centred and symmetrical for either wrist |
| Square watch (Apple Watch) | The same order from top to bottom. The rest empties along the rounded edge of the screen, the button is a full-width capsule at the bottom, the two wheels fill the width. The other routines are behind a small capsule above "Start", and lists have an arrow at the top left beside the swipe to the right |
| Garmin watch | As the round watch, with keys in place of the wheel: see `garmin.md` |

Progress has three parts, Effort, Muscles and Strength: chosen with buttons on a phone, one below the other from 900. The
calendar belongs to Effort and Muscles, so on a phone it is in both. The
home page adds the calendar of the year from 900, where there is room for it; on a phone it is in Progress. From 1500 pages are 1240 wide instead of 1120.

### Moving around

Each tab is a place of its own (`web/src/lib/tabs.ts`):

- A tab opens as it was left: the same page, at the same height, with the same filters. This lasts until the app is closed.
  Changes to a routine or a gym are saved; a code or a text pasted and not yet used is not kept.
- A page opens in the tab it was opened from, which stays lit, wherever that page is usually found: a routine opened from
  Train is in Train, and going back leads to Train. Only what leads to the first page of a tab ("Other routines") opens that tab.
- The phone's back and the arrow of a page close that page and never lead to another tab. From the first page of a tab
  the phone's back goes to Train, and from Train it leaves the app: never through the list of everything that was looked at.
- A tap on the tab already open goes back to its first page; when that is the page in sight, to its top.
- The workout in progress is open in one tab only: the strip of the workout leads there.

An empty page says what will be there and, where there is
something to do about it, has the button that does it; it shows no filters and no empty tables.

A chart never makes a cliff out of nothing: its axis covers at least a few units of what it measures. A chart of one
session has no "last value" beside its title.

"Heart rate" opens on the cardio with one result for all the machines: the beats for the same effort, what it means in a sentence, then a chart per
activity with sessions alike. It says what is missing for a comparison, and closed below, which sessions were not compared and why.

Settings are one screen: a search field, then a line per subject in groups with a small title, each opening its own page.
One menu for everything: the phone app has no second list, its subjects stand among the others (`app-host.md`, `settingsSubjects`).

| Group | Lines |
| --- | --- |
| Training | Gym and rest; in the phone app also Watch, Cardio machines and, with a server, Health data |
| App | Language and units; Exercise pictures (figure, animations, room they take); AI assistant |
| Your data | Connect a server (phone app without one) or Devices; Data and copies |
| Who runs the server (administrator) | People on this server; Feedback on the app |
| no title, last | About: version, privacy, source code, licences, and the phone app's own page with its version and test mode |

"Disconnect this device", in the phone app "Disconnect from the server", closes the list, because it must work without the server too. A new setting goes into one of these pages, never
loose in the list, which has no switches and no icons. The second line of a row says how it is set, or what is inside when the
name does not tell; a problem with sending the data shows there. No line waits for the server to take its place: the others would
move under a finger.

The app may do many things, but it must stay simple. Before adding a setting, look for a default that suits nearly everybody
and makes it needless. One that is really needed goes in the group where people would look for it, with a name that says what it
does, and the same readers as for any text (below, "Words") say whether they find it and understand it.

The search finds settings by the first letters of any word of their name, of their page and of what people call them, in both
languages ("lb", "backup", "Garmin"), and only those this person has. The results take the place of the groups, each with its page
below; a tap opens the page at that setting and marks it for a moment. Going back finds the results again. The field never takes the keyboard by itself. The
names come from the same texts as the pages, and a setting without its line in `web/src/lib/settings.ts` does not compile or fails a test. "Coach" always means a
person, "assistant" the AI.

Without a server, "Create routines with your own AI" (`shared-routine.md`) is a side function: one line at the end of Routines, the same with and
without routines, and a result of the search of the settings, where people look for "AI". It has no button on the home page and no line in the settings.

The heart and health pages open from the first part of Progress, right under the last four weeks. The list of the
exercises stands under Strength, what is done as cardio under Effort.

The page of a barbell lift with a strength level (`stats.md`) shows it above the records: the name large, what it means in
people ("Stronger than 3 in 4 lifters of your sex and weight"), a bar of five parts with the kg where each begins, and in small who the
people are and the body weight used. What is missing, sex or body weight, is asked there and nowhere else.

No page or feature exists only on one width of the web app. Native Android screens keep the header
and margins of the web pages they are opened from.

On a phone the app is always upright: the Android and iPhone apps, and the web app installed from an Android browser (`orientation` in its
manifest). Turned on its side, a large phone would be wide enough for the PC layout and far too low for it. Tablets
turn freely from Android 16, which ignores the lock on large screens; on older ones the Android app stays upright. A
page open in the browser follows the phone's own setting.

### Keyboard of a phone

One rule for every page (`web/src/lib/keyboard.ts` and the block "Keyboard" of `styles.css`):

- While it is open, the tabs, the strip of the workout and the bar of the workout give their room to what is being written, and
  the "Save" of a routine goes back to its place in the page. They return as soon as the keyboard closes, also when it was closed
  with the phone's back gesture and the field is still chosen.
- Nothing stays out of reach under it: the page can be moved up to its end, and a full page sheet ends above the keyboard.
- Our Android and iPhone apps make the page shorter; Chrome does it because `index.html` asks (`interactive-widget`); Safari lays
  the keyboard over the page, and the styles use `--keyboard`, the height it covers. A page never measures the keyboard itself.
- The Android app keeps the keyboard's inset from the WebView, which would otherwise make room for it a second time.

## Connecting a device

- A device that is not connected shows one page with one thing to do: a name on a new server, a code on any other.
- Nobody is asked for a token. A code is shown as a QR code, black on white in both themes, with the address and the
  eight characters below it for who types it, and how long it lasts.
- Nothing connects by itself: the page or the app opened by a QR code asks first, and the app shows the address.
- Without a server (`local-mode.md`) the first page says in two sentences where the data are and that a backup is
  needed, then has one button to begin and one to load a backup. On an iPhone it first says to add the app to the Home
  Screen. What needs a server is not shown at all, rather than shown and refused.
- An assistant that asks to connect gets one page: who asks, what it will read and where that goes, two choices (changing data, health
  data) and two buttons. Health data start off. For a site we do not know there is a warning with a border in the danger
  colour, changing data starts off too, and the main button is the one that refuses.
- After the first profile is created, a short list says what is worth doing next. All of it can be skipped. Once the person has gone to the routines from
  there, the list does not come back.
- The first page of the phone apps and the page of the server speak to who was invited too, not only to who runs a server. They never name a token. "Test connection" is there only
  when there is something to test. A server that does not answer comes with what to check: the network at home, the address and the connection elsewhere.

## Gyms

- A person uses one gym at a time, their own or one shared with them. The list in "Gym and rest" says which one is in use, and
  each of the others has a button to use it.
- Describing a gym is never asked for to make a routine or to train.
- Without a choice the gym in use is the only one the person owns. Somebody else's is never used unasked: while one is shared and none is in use, a line on the home page offers it. It goes once opened. The first gym somebody makes is ticked for use when none is in use.
- Someone else's gym is a page to read, with the same **Edit** button as everywhere. Pressing it says whose it is and
  offers a copy to change, which becomes the gym in use. There is no other way to change it, and nothing is refused after it was typed.
- A QR code gives a copy, to people outside the group too: whoever scans it sees what is in the gym, then takes it with one button.
- Passing a gym to another owner is at the bottom of its page, beside deleting it. It asks first, then shows a code; nothing
  changes until the other person accepts. The page of a shared gym tells its owner that they are the owner.
- Only the owner sees with whom a gym is shared, and the box that lets the others change it.
- Plates are asked in one of two ways, chosen first: sizes only (a commercial gym), where each size available gets a tap and the number has no limit, or
  counted one by one (a home). Dumbbells are ranges, each with its step. Cables and machines have a step too, which may stay empty.
- Bars, plates, dumbbells and machines each say if they are marked in kg or in pounds. A new gym starts from the unit of the profile.

## Routine

- Who has no routine finds "Choose a ready routine" ("Scegli una scheda pronta") under the button that creates one, on the home page and among the routines. The page has three rows named by
  what one can use: machines, dumbbells, nothing. It asks nothing and saves nothing until the routine is taken (`shared-routine.md`, "Ready routines"). With a routine, sent or made, the button is gone.
- A tap on a routine opens a page to read it. "Start" stays the main button; "Change routine" ("Modifica scheda") and "Share routine" ("Condividi scheda") are large buttons, and so is "Delete routine"
  ("Elimina scheda") at the end, in the danger colour, which asks before it deletes.
- Under the name, small: from whom it was received, and whether it was changed since.
- Sharing is one page: the name or message to add, the friends to choose, the gym to invite to, whether the notes go along, then the link and the QR code. It says that the loads stay out.
- A routine that arrives is a line on the home page until it is answered. Its page says who sent it, shows it with the loads for this person and where they come from, then the choices as large buttons, "Decline" last, in the danger colour.
  Under "for one workout only" stands that the routine is then deleted. The home page does not push to create a first routine while one waits.
  The same page for a link, a code and a friend.
- A load an assistant guessed has "(estimated weight)" ("(peso stimato)") beside it. A missing one says so.
- Last among the options of an exercise, only in a routine already saved and with a load (never while a new one is written): "Suggested increase" ("Aumento proposto") says what is proposed after a workout: automatic unless
  the person chooses a smallest increase or never.
- A proposal of the assistant for a friend is a card with the name of the friend on it and the button "Send to …" ("Invia a …"), never "Approve": the button says what happens.

## Invitations

- One invitation gives everything: who runs the server says for whom (one person, several), then what comes with the profile (a gym, a group). For one person the group is ticked, for several it is not.
- Its page has the QR code, then the main action: sending the link to one person, printing the sign for several. Who came in and the limits are rows that open in place. Closing it is at the bottom and says what stays.
- The sign holds the name of the gym, one line on the app, the QR code and what to do. Nothing else is printed.
- Whoever opens it reads who invites, what they get, at which address their workouts are kept and who can read them, then writes a name and accepts once. Only the group has a box to tick.
- Two more buttons are for who has a profile there already and for who uses the app elsewhere. None of them loses data.
- After accepting on a phone the steps have numbers, because the store takes people away from the page: install, come back, open the app. The page is found again by opening the invitation. Going on in the browser is always offered.
- The first page of the phone apps starts from the invitation too, then from beginning without one.

## People

- Friends, people one coaches, one's coach and the choice to share are one page with a tab of its own, "People" ("Persone"): looking at someone is
  something one comes back to, like the history, not a setting. The search of the settings leads there too.
- The tab is there for who is on a server with somebody else, or on one that sends copies to another: also before anybody
  shares, because that is chosen there, and without a group, because an invitation to be coached needs none. Nobody else sees it, nor does the app without a server. The device remembers it, so that it is in its place from the start and without a network.
- From top to bottom: a coach who asks, one's own coach, people one coaches, friends, friends on the other server, sharing, then "Coach" with two buttons, always there: "Coach someone"
  ("Allena una persona") and "I have a coach's code" ("Ho il codice di un coach").
- One's own coach is a row. It opens a page with what they see and do, in the same words as before accepting, and the button that ends it.
- An invitation is one page: the QR code, the code to type, the button that sends the link, until when it lasts and for which server. It turns by itself into "… has accepted you".
  The coach ends the coaching of someone who accepted an invitation with a small button under that person's routines.
- A link opened where nobody is signed in offers the app first, then the code to type and the browser. It does not say who the coach is.
- A person is a row like a workout: the muscles of the last one, the name, then when and what ("Today · Push"). Who trained last comes first.
  A friend opens on the history, a person one coaches on the routines.
- In a group and not sharing yet, the button that shares is the main one. With more groups, or once it is on, it is a box to tick.
- Under what friends see stand three boxes: heart rate and routine notes on at first, session notes off, because they are more private. They are there before the button that shares, and under the box once it is on.
  Nobody is asked anything of this when they first open the app.
- Who is in a group and has finished no workout yet finds a line on the home page that leads to "People", without names. It goes once opened. At most one such line shows: the one about the gym comes first.
  With no routine yet it stands under the buttons, because neither is needed to begin.
- A coach who asks shows as one line on the home page and as a dot on the tab, until "Accept" or "Not now". After "Not now" the request stays at the end of the page.

## Looking at someone else

- While the pages show a friend or a person one coaches, a bar in the button colour stays at the top with their name
  and the way back, which leads to **People**. There is no **Train** tab: nobody trains for someone else.
- What the level does not allow is not shown at all, rather than shown and refused.
- Whoever is asked to accept a coach reads what the coach will see before the button.

## The assistant in the app

- It opens from the button "Assistant" ("Assistente") at the top right of the main pages and of the workout in progress, always the same and with an empty field. Where the server has none, or
  the person is not enabled, nothing of it is shown. With no routine yet, "Ask the assistant" ("Chiedi all'assistente") is also under the button that creates one.
  A new routine, while empty, has "Have the assistant write it" ("Falla scrivere all'assistente") under "Add exercise".
  On narrow screens the button is the word alone, so that the longest day fits beside it.
- The first time, one page says what is sent and to whom, what stays off (health data) and that it can be wrong, then has the button.
- The person's messages are bubbles on the right, the answers plain text as wide as the column, with bold and lists only.
- A proposal stands under the answer that made it, with what changes and its two buttons. Once decided it is one line that opens the routine.
  A saved note is one line too.
- The field stays above the tabs, in one line with the camera and "Send" ("Invia"). The microphone is inside the field, at its end. Pictures to send stand above it, each with its remove button. While it listens there is only "Stop" ("Ferma").
  In the Android app the camera button opens a line with "Camera" and "Gallery" ("Fotocamera", "Galleria"); elsewhere the browser asks that itself.
  Spoken words go into the field, never straight to the assistant. Whoever is at the end of the chat stays there when the
  keyboard opens and while the field grows, up to about five lines; whoever was reading further up is not moved.
- Feedback on the app is a card with its text and two buttons; once decided, the same text in a plain box.
- With two or more gyms, a line above the field says for which one it writes ("Gym", "Palestra"), and a tap chooses another. With one there is nothing to choose
  and nothing is shown. A message for a gym that is not the person's own says so under its text. After six hours the chat goes back to their own.
- The assistant has no tab of its own: the tabs are the pages about training and people, and are hidden during a workout, while it is optional, needs the network, and is most useful where it knows
  the subject. "Personal trainer" would sound like a person, as "Coach" is.
- The page of a gym ("Ask for a routine for this gym", "Chiedi una scheda per questa palestra") and that of a routine lead to it too. This opens the same chat with the first words in the field, never sent by
  themselves, and with that gym chosen. What was already written there stays.
- A change to a gym is a card too: what is added, corrected and removed, one line each, with the weight. For the gym of someone else it says that the change goes in
  a copy, and the button says "Make a copy with the changes" ("Fai una copia con le modifiche").
- In the workout in progress the same button is at the top right, before "Finish" ("Termina"), and never among the tools of an exercise: it is about the whole workout. The name of the
  workout is the first line of the page, also for who has no assistant, so that the header has room. Where the words do not fit (very large text) the button is its picture alone. With an empty field it offers three ways to begin
  ("I failed a set", "Ho fallito una serie"), which the person completes; they go after the first message of that workout. The bar with the rest stays in sight and leads back.
- A change to a workout is a card with one line per set, the old value struck through and the new one; sets in a row that change in the same way are one line.
  "Apply" ("Applica") changes the workout at once and goes back to it; in the chat the card becomes one line. For a finished workout the chat stays open.
- The reason of a change to today's workout is on the card under "In the notes of the workout" ("Nelle note dell'allenamento"), where it goes once applied.
- A change from the assistant that the person connected waits as one line above the bar of the workout, "Proposed for today" ("Proposta per oggi"): the buttons of the
  bar do not move. A tap opens it over the page, with "Apply" and "Reject" large, one under the other. A newer one never takes its place by itself under the finger. For a
  moment after the choice the bar takes no tap.
- A finished workout has "Ask about this workout" ("Chiedi di questo allenamento") at the end of its page.
- A problem says what happened and who can solve it, with "Try again" ("Riprova") only where it may help.
- "The assistant you connect" ("L'assistente che colleghi") is always the one from outside, with its own permissions.

## Workout in progress

- Looking never starts anything: a tap on a routine opens its exercises. A workout starts only from a
  button that says so, in the lists, on the home page and inside the routine, where it stays in sight.
  While another workout is in progress the routine says which one, with the way back to it.
- The exercise to do is open, the others closed; a tap opens or closes any of them. When the last set
  of an exercise is done, the next one opens and comes into view.
- Every set is a line that opens: closed it says its number, load and reps, those of the last time in a grey column titled "last time" ("ultima volta"),
  and a green tick, without a word, once it is done (screen readers hear "Done"). One is open at a time, the set to do unless another is tapped; a tap
  on its title closes it, and the set to do comes back.
- Open, it has a frame and a title ("Set 2 of 4") in the same columns, load and reps in large digits one above the other, each between "−" and "+", and under
  them the button that ticks it, "✓ Done" ("✓ Fatta"), or "Remove the tick" ("Togli la spunta") on a set that has it. It is the only place where a set is ticked.
  "kg per hand" and "reps each side" are said under the digits only. A set held for a time also has "Start the timer" there.
- Closed, an exercise says under its name what is to do, "4 sets · 8–10 reps · 75 kg", or, finished, what was done: a line for each load, with the reps of
  the sets in a row that had it, "90 kg × 5, 5, 5, 4 reps", "8 kg per hand × 15, 15, 15 reps"; without a load "10, 9, 7 reps". A long line breaks only after
  the load or between two sets. No table: it takes more height for equal sets, repeats their load and has no room for more than five.
- In the first working set of an exercise never done, with no load, one line says how to begin: enter the weight, light, with 3 or 4 reps left. For a load per hand it adds that one dumbbell is written. No number is
  suggested. Not on machines that help. The kinds of set and the estimated 1RM are explained in one line where they appear.
- "Finish" ("Termina") with no set ticked offers "Discard workout" instead of a refusal. A finished workout opened again keeps the notice.
- "−" and "+" go to the nearest load that the gym in use can make with its bars, plates and dumbbells; for a cable or a machine by the step the gym
  says, or 2.5 kg.
- Everything that can be pressed has the grey or the dark ground of a button, never a word with only a line under it. "…" always means the options of what it
  stands beside: a set, an exercise, a superset. They open in a panel from the bottom, made of the same buttons.
- Options of a set: its kind, per hand or total, "Remove set". Options of an exercise: superset, notes, warm-ups, replace, move, reps in all or each side, remove.
  "+ Set" ("+ Serie") stands under the sets.
- Plates per side, and a dumbbell, that are marked in the other unit are written as they are marked ("per side 45 lb + 25 lb"). In the bar at the bottom the next exercise
  has its place in the superset before its name.
- Under the name of an exercise a button with a stopwatch says its rest, in a superset the one after the round. It opens "Rest" ("Recupero"), with "−" and "+" of 15
  seconds for the rest between sets, or after each exercise and after the round, and for the one between warm-ups while some are left. It changes the sets still to do and the rest that runs,
  in this workout only: the routine stays as it is. "−15" and "+15" in the bar at the bottom change only the rest that runs.
- An exercise has two notes, "Notes" ("Note") in its options: the routine note ("Nota della scheda"), kept in the routine and found again every time, and the
  session note ("Nota della sessione"), which stays in this workout. Those written stand under the name of the exercise, each with a small "Routine" or
  "Session" before it; at most two lines each: a tap opens them whole. The
  session note of an exercise that was skipped goes, with its name, into the note of the workout. The routine note is also in the routine. The finished workout shows both, whole and with the same two words: the routine note as it was that day. Without a routine there is only the second.
- "Superset or circuit" lists the exercises left: those chosen are done in turns, wherever they are in the workout, and come together where the highest of them is when the panel
  closes. One that would leave another group shows its place there. The same list, from the "…" beside the title of the group, takes them out. Sets already done stay before the first round: with two of four done, the
  third is done in turns with the first of the other exercise.
- A digit can also be typed. Over the keyboard of a phone a bar has the last time and "Next" ("Avanti"), then "OK"; with a real keyboard the arrows change it.
- The bar at the bottom has the rest and the next set, with no button to tick. The next set is always there, from the first one on, as a row like those of the exercises: small
  picture, name on one line, then "Next set" ("Prossima serie") with load and reps, never cut. A tap opens that set wherever the page was left. When a set opens, the page moves until
  its "Done" is above the bar, also with large letters.
- The picture of an exercise has a small play mark, or an "i" when it has instructions but no animation: a tap shows how it is done, animation and instructions,
  over the page. The rest keeps running, and the phone's back closes it. Nothing opens by itself.
- Under the animation, "How it is going" ("Come sta andando") opens the records and charts of that exercise, if it was ever
  done. Going back finds the routine or the workout as it was.
- The instructions of an exercise are three points: how to start, how to move, what to avoid. The full text is
  one tap below, under "Step by step" ("Passo per passo"). On a wide page they stand under the animation.
- While resting, the time is large enough to be read from the bench, with the next set under it and "−15 s" and "+15 s" beside it, under the word "Rest" ("Recupero").
- Exercises done in turns are held together the same way in the routine, in the workout and in a finished one: one
  title on a tint of the group's colour, one bar 6 wide in that colour beside them all, 28 of space from what comes before and
  after. Each group has a letter, in the order they come, and its exercises say their place before the name, "A1", "A2", "B1", on the same colour: the
  letter tells groups apart for who does not see the colours. Four colours (blue, magenta, petrol, dark violet), then again from the first; never the green of a tick,
  the red of a warning or the colour of warm-ups. A finished group has a green tick beside its title. The title is "Superset" for two exercises and "Circuit" ("Circuito") from three on, which work the
  same, with the rounds: "Superset A, 3 rounds", then "round 2 of 3" once begun. During the workout it stays in sight.
- Going from one exercise of a group to the next without a rest, the bar at the bottom says "No rest, go to"
  with the exercise as large as during a rest. With a rest planned there, it counts down like any other.
- In the routine a number changed on a set goes down to the later sets of the same kind that had the same one. Sets are called as in the
  workout (R1, 1, 2) and a tap on that name changes the kind in both. A range typed the wrong way round is put in order when it is saved.
- In the routine the rest of an exercise in a group is called by its place: "Rest before the next exercise"
  ("Recupero prima del prossimo esercizio"), or "Rest after the round" ("Recupero a fine giro") on the last one.
  Rests stay with the place when exercises swap; an exercise put before another goes on without a rest.
- In the routine "Superset with the next exercise" makes a group or adds to it, "Take out of the superset" leaves the others
  together. Moving never breaks a group: inside it the exercises swap, from its edge the whole group moves.
- A superset stays still: going from one of its exercises to the other scrolls only if the set to do is out
  of view. Then the name of its exercise comes with it, if both fit.
- "Remove the tick" takes it away, without asking; the values stay. Ticked again within 15 seconds, or when others had been done after it,
  the set takes back the time it had and the rest that runs goes on: it was a correction, not a new set. Load and reps of a set that is
  done are corrected without touching its tick, and never start a rest.
- A corrected load also changes the later sets not yet done that had the same one, and corrected reps those with the same load and
  reps: who did 6 instead of 8 finds 6 on the next ones, on the phone and on the watch, with a range or a fixed number. The number
  is what the next set starts from; the goal of the plan stays in sight and never changes. Warm-ups keep their reps to themselves. The first number
  typed always fills the later sets that have none. The last set done passes on its correction too, one with others done after it does not.
- After a set well under its goal (`stats.md`, "Lighter load during a workout") a line above the rest says "4 reps, goal 6–8" with "Go down to 67.5 kg"
  ("Scendi a 67,5 kg"). Taken, it stays with "Undo" until the next set, so that nothing moves under the finger. Left alone, it goes by itself.
- A set planned as a range starts from the first working set of the last time with the same load, kept
  inside the range; with a new load, from the top of the range.
- The minutes trained stand in the header as a button with the pause sign: a tap puts the workout on hold. It is the only place, because it is
  needed rarely and the bar at the bottom belongs to the rest. While a held set is timed they are plain text.
- On hold the minutes stand still and the bar at the bottom says "Paused for 25 min" ("In pausa da 25 min"), with "Resume" ("Riprendi"). Doing a set, on the phone or on the watch, also resumes. The home page says since when, and its
  button resumes too; the strip on the other pages says "Paused". Rests do not ring meanwhile. After it, a rest goes on only if some of it is left.
- A workout finished while on hold ends when the pause began. A corrected one has no pause button.
- After a set is ticked, taps on the sets are ignored for 0.7 seconds: the next one has just opened under the finger.
- A set held for a time, such as a plank, has "Start the timer" ("Avvia il tempo") above the button that ticks it. Five seconds
  to get into position count down, with "Cancel", then the time counts up, as large as a rest, and the button at the bottom is "Stop"
  ("Ferma"): it ticks the set with the time held. It rings at the start and at the goal, and never stops by itself. Phone and
  watch show the same time and either can stop it. "Done" ticks it without the timer, with the
  seconds typed; it is not there while the time runs.
- An exercise held on one side and then on the other, such as the side plank, has two times in each set, "seconds, right side" and "seconds, left side"
  ("secondi, lato destro", "secondi, lato sinistro"). The button starts the right side ("Start the right side", "Avvia il lato destro"), and when that is
  stopped, the left one; no rest runs in between, and the set is ticked when the left side is stopped. In the lines of the sets the two
  times stand under "right / left" ("destro / sinistro"); elsewhere equal ones are written once ("0:45 each side", "0:45 per lato"), others as
  "R 0:45 · L 0:40" ("dx", "sx"). The goal is that of one side. The catalog says which exercises are so; for the others,
  and to go back to one time, "Time" ("Tempo") in the options of the exercise has "One for the set" and "One for each side"
  ("Uno per la serie", "Uno per lato"). It is the same the next time.
- A rest counts down, on phone and watch with the same number (a second begun counts whole, as on a clock that runs to zero), and rings once wherever the user is in the app. Then the phone says "Rest over" ("Recupero finito") in the colour of the accent, the "Go" of the watch, with how
  long ago in small ("+0:25"). "+15 s" still works: over by 3 seconds it gives 12, and never less than 10; then it rings again. "−15 s" waits, dimmed.
  Phone and watch always vibrate. In "Gym and rest" each can also be told to beep on vibrate or silent; both are off at first,
  because in a gym with other people a phone on silent must stay silent.
- A set done by reps is not ticked without its reps: the field opens instead. The same happens once for
  a missing load; a second tap ticks the set without it.
- A set is removed from its own options. No red button beside what is pressed at every set.
- An exercise whose turn is later has "Do now" ("Fai ora"): it is done first, then the workout goes on from
  where it was. "Replace exercise", in its options, puts another one in its place with the sets left.
  Its list begins with up to 8 similar ones: same main muscle, same kind of movement (`mechanic`, `force`), possible in the gym in use, not already
  in the workout; with a load first when the first one has it. A choice of equipment (barbell, dumbbells, cables, …) shows all those that use it.
  Then every exercise as always; a search looks through all of them. With nothing similar the list is the usual one.
- A routine made for one workout says so in the lists and in its proposal, and is the next one on the home page for three days. Inside,
  one box keeps it for good.
- A routine can have fixed days: seven buttons under its name, none chosen at first. The line below always says what happens: without
  days it goes in automatic rotation, with days it is suggested first on those, and a skipped one again on the first day
  with no other routine planned.
  The home page says why a routine is there: "Planned for today" ("In programma oggi"), "Planned for Thursday" ("In programma giovedì"),
  "It was planned for Monday" ("Era in programma lunedì"), "Next routine" ("Prossima scheda") for the rotation. Lists show the days.
- A proposal for a routine shows what changes, old value and new, with the whole routine one tap away.
  Everything the workout follows is in it: also per hand or per side, drop and failure sets, a rest of their own, notes.
  A new routine is shown whole, as its page will show it: pictures, warm-ups, rests and notes too. A new name is a line of its own.
  Its two buttons stay in sight at the bottom of the screen while the card scrolls, over the tabs or the field of the chat. So the warnings
  and one line on what approving does (the routine is added, or the one with that name changes) are at the top, before the exercises.
  An earlier version of a routine is shown the same way before going back to it.
- An exercise the search does not find is created from there: name, how it is counted, main muscle.
- On the other pages a strip above the tabs leads back to the workout; it hides nothing between itself
  and the tabs. The home page has its own button for that, so there the strip shows only while a rest or a set is timed, or a machine is recorded.
- While a set is recorded on a machine, what is at the bottom leads into the recording: the strip on the other pages has the name of the
  exercise and "Recording" ("Registrazione in corso"), and so has the bar of the workout when that is the set to do. Back goes to the workout, then to the page of
  before. In the exercise the button that began it says "Back to the recording" ("Torna alla registrazione"), and no other set offers to record.
  A rest is not shown on the strip once the set after it is being recorded; for another set its time takes the place of the exercise.
  With another set to do the bar stays on that one. "Resume workout" on the home page opens the workout as always.
- The list where an exercise is chosen is closed by the phone's back, like everything that covers the page.
- "−" and "+" move a held set by 5 seconds. A set without a load reads "10 reps", never "0 kg".
- "Per hand" can be chosen only for what has two loads, such as dumbbells: not for a bar, a machine, a cable or a band.
- The page of a finished workout shows the result first (muscles, duration, sets, volume, records), then
  asks how it went. Pain is first a yes or no, and the scale from 1 to 10 comes only after yes: beside energy, where low is bad, a scale
  where low is good is misread. The answers given (energy, pain, reps left) stand there once the questions are closed.
- Before those questions, "Weights for next time" ("Pesi per la prossima volta"): one line per exercise that is ready for more, old and new
  load and why, a tick to leave one out when there are more, and one button that changes the routine. Afterwards the same panel says so and
  can put the previous weights back. The page of the routine has the same panel until the next workout, with an ordinary button: there the main one starts the workout. With nothing to offer it is not there.
- In it each exercise has a small table, one row per set: number, load, reps, in the same columns under every exercise.
  The unit stands once above the column ("kg per hand"). Warm-ups come first under their own title, in grey with their number
  in the warm-up colour; drop sets and sets to failure are named in full. A tap anywhere on an exercise opens its trend.
- A finished workout is corrected with the button at the top of its page, and deleted at the bottom. While it is being corrected, the home page
  and the buttons say so.
- The rest outside the app, in the phone's notifications and on the iPhone's Lock Screen: next exercise and set, the time
  left in digits larger than the rest, and under them a bar as wide as the notification that empties from right to left. It is the edge of the watch laid
  flat: 4 thick, round ends, text colour on line colour, the same part left.
- On the watch: the same set, load, reps and countdown, and one button that confirms. Its colours are
  those of the dark theme on black. When a rest is over it vibrates and says "Go" ("Via"), without
  counting on. Name of the exercise on one line, no charts, and the icon of the exercise only in the two places below.
- On the treadmill one press ends everything: "Stop and save" on its screen, or the tick of its set on the
  phone or on the watch. The belt starts only from its screen, after a large countdown with "Cancel".
- On the watch a set held for a time shows its goal large, then the seconds in its place; the button says "Start", "Cancel", "Stop".
  The screen stays on while the time runs, for 10 minutes at most.
- On the watch a set being recorded on a treadmill or another machine is not closed by one tap: it asks "Stop the recording?", with
  "Stop" in the middle and "Go on" at the bottom, where the check mark was. Ordinary sets keep the one tap.
- **Cardio on the watch** has no numbers to choose, so the heart rate stands large in the middle with a grey heart beside it, and under it the time
  or the distance with the goal in grey ("12:40 / 30:00", "1.9 / 3 km"). The ring along the edge, white on the line colour, **fills up** to the goal and
  turns green when it is reached, with "Goal reached" above the name and one vibration; the time goes on. Green stays the colour of what is done. No goal, no ring.
  The ring of a rest is told apart because it empties, with "Rest" ("Recupero") above the name and the time left large in the middle in place of the heart rate.
  Without a heart rate the time takes its large place. The button says "Start" and "Stop", and stopping always asks first, as for a recording.
  The only set of an exercise has no "1/1". With the wrist down the same in grey, with whole minutes ("12 / 30 min").
- For an exercise of a superset or circuit the watch shows a small grey line above its name, "Superset A1" or
  "Circuit B3", as on the phone. No bar and no colour beside it: the edge is for the rest and the goal of cardio.
- When the set after this one is of another exercise, the watch says it in one small line above the button: "Then A2 Pull-up" ("Poi A2 Trazioni alla sbarra"), "Then" and
  the place in the superset in grey, the name in the text colour. The place is always whole, a long name ends in "…". Not on cardio, whose middle is full, nor with the wrist down.
- **The ring along the edge of the watch** has one place and one shape, with the wrist up or down: only its light changes. While the watch is in use the ring of a rest flows without steps; with the
  wrist down, or with the animations of the system off, it moves once a second, as on Garmin. When the wrist comes up the ring stays as it is and the rest of the screen fades in around it, in 250 ms.
  A rest keeps all its places: the time left large in the middle, the load and reps under it, the lines on top, in grey with the wrist down, without the button and the "Then" line. Waking, they only grow brighter.
  The rest of a set with a value missing, or of cardio, keeps the smaller time at the bottom.
- **The rest on the watch**, before a set with load, reps or a time to hold: in the middle the time left, alone and as large as the room allows (56 sp, 48 on small watches),
  and under it the load and reps to do ("22 kg × 10 reps"), or "Goal 1:00" ("Obiettivo 1:00") with the load before it. The first line has the set and the reps aimed at, without the
  time. A tap anywhere in that middle, or the crown, brings back the numbers to change, with the time left in the first line; the first step of the crown only does that. After 8 s untouched the rest comes back, with what was chosen. They are there from the start
  when a value is missing. The button is the one of the set. When the rest ends, time and line fade out, then the numbers fade in, 300 ms in all; "Go" is there at once, and
  with animations turned off the change is immediate. Where room is short the time gets smaller, and nothing is cut. No icon beside the time: it weighs too much and takes its room. The same with the wrist down. Not on Garmin.
- **A new exercise on the watch** is shown by its icon, large in the middle in place of the rest or of the numbers and of the "Then" line, for two and a half seconds in all: it comes in
  250 ms, growing a little, and goes in 300 ms. Only before the first set of an exercise of which no set is done, warm-ups included: in a superset once for each exercise, not at every round. Header, edge of the rest and
  button stay, and the rest goes on. A tap or the crown sends it away at once. It is not made up for later: not when the set came due with the wrist down or with the list open, nor with five seconds of rest
  or less, nor with a screen reader. With animations turned off it comes and goes without moving. Not on cardio. Not on Garmin.
- The icons on the watch are the ones of the app, on `stage`, square with corners of about a quarter of the side: a circle cuts bars and machines. They are inside the watch app, 192 pixels wide and already on `stage` (2 to 3 MB in all), so nothing more travels during a workout.
- **The whole workout on the watch.** Swiping left during a workout opens the list of its exercises, on the one to do; the crown or the finger scrolls it. Above it "5 sets of 20 done". Each exercise has its
  icon at the left (32 dp, 28 on small watches; without one its place stays empty; not on Garmin), its name, on two lines if needed, and what was done or is to do under it, one line for each load (`watch-protocol.md`, "Next exercise and list of the workout"): done ones with the green tick, the one to do in a thin grey
  frame, those begun with the line in the text colour. It is only for looking: rows have no ground and cannot be pressed. The edge of a rest goes on around it.
  Swiping right goes back to the set, without the question on finishing. It also goes back by itself when the rest ends and when the wrist goes down, not while every set is done; the button then takes no tap for 0.8 s.
  Until it has been opened once, a line says so for 6 s at a workout, "Swipe left to see the exercises" ("Scorri a sinistra per vedere gli esercizi"), never in the same workout as
  the one on finishing. On Apple Watch the arrow at the top left goes back too, and with the "Then" line the place in the group stands before the set, "A1 · 2/3", instead of on a line of its own, as it does with the wrist down, except in a rest, which keeps its places. On Garmin watches it is "Exercises" ("Esercizi") in the menu.
- The watch shows the heart rate and the time of day small and grey at the very top, on every screen of the
  workout, dimmed ones too: far from the countdown and never bold, so that the two are not mixed up. The time
  has 12 or 24 hours as the watch is set. When it measures but has read nothing for 10 s, it shows
  "♥ --" there, also on cardio: the sensor cannot read the wrist. With the wrist down a missing reading is left out, except during a rest. On cardio the heart rate is
  not repeated there while it stands large.
- Speed measured by the watch is never shown during the workout, only in the table of the finished one:
  the fastest rep, a small grey bar per rep and how much slower the last one was. From 30% on, in a working set, the last bar
  and its number are in the text colour, with no word about effort. A rep that was not measured whole leaves a gap; when it is the last, there is no number.
- With the wrist down the watch keeps showing the set, the exercise, load and reps. The rest counts down there
  too, every second, with the edge that empties as on the lit screen, in grey. A rest is always said as the
  time left, never as the time of day it ends at.
- The watch opens on the workout by itself when one starts on the phone. A switch in its "More" ("Altro")
  turns this off. It closes by itself when the workout ends on the phone.
- Without a workout the watch shows the next routine, with the line of the home page on why, its length and "Start" ("Inizia") at the bottom. "Other
  routines" ("Altre schede") above it opens the list; a tap there opens that routine, and starts nothing. Swiping right goes back.
- During a workout a swipe to the right asks "Finish the workout?" ("Terminare l'allenamento?"), with "Finish and save" in the middle and "Go on" at the
  bottom, as for a recording. Without a set done it offers to delete it. A line says so for 6 s at each workout, until the person has done it once. With all sets done "Finish" is the button at the bottom.
- Finished without the phone, the watch says that the workout is saved there and arrives when the phone app is opened nearby.
- The button at the bottom is always the small edge button of Wear OS, the same shape on every screen.
- The watch app has one icon in the app list. The heart rate strap opens from "More" ("Altro"), only without
  a workout: at the end of the list of routines, or on the first screen without a list; the sensor is there only with the watch's test mode on.

## Words

The language, Italian or English, is the first choice of "Language and units" in Settings and belongs to the profile, so it is the same on every
device; until it is chosen, it is that of the browser. It covers the web app, also inside the Android app, the
rest notification, and the names and labels sent to the watch. The native Android screens and the watch app's own words
follow the language of the device, or the one chosen for the app in the system settings.

Right under it, a second choice for the names of the exercises alone: many people say "shoulder press" and want the rest
in Italian. Until it is chosen, it follows the first. The search of the exercises never depends on it: it finds an
exercise by its Italian name, its English one and what people call it in a gym, and when the name found is not the one
shown, it stands under it in small.

**Clear before short.** Full sentences, as a person would say them, simple and serious: who does what, and why when it is not
obvious. No sentence loses its subject, its verb or its reason to save a line. What is not needed is left out whole. A long
explanation is split into short paragraphs; when it is only background it opens with a tap ("How it is calculated"). Warnings,
confirmations and what is said about privacy are never hidden.

New or changed texts are read, before they go in, by independent readers with different experience (someone new to the gym, someone
who trains, someone careful with their data), who say what is unclear and which version they prefer. How many, and when, is in [`checks.md`](checks.md).

Both languages use the plain words of a gym, sentence case, no exclamation marks, no full stop on
buttons. The same thing has the same name everywhere:

| English | Italian |
| --- | --- |
| Workout, routine, exercise | Allenamento, scheda, esercizio |
| Set, reps, rest | Serie, ripetizioni (rip.), recupero |
| Warm-up | Riscaldamento |
| Set done | Serie fatta |
| Last time | L'ultima volta |
| Rest over | Recupero finito |
| Heart rate | Battiti |
| Treadmill | Tapis roulant |
| Exercise bike | Cyclette |
| Elliptical | Ellittica |
| Rowing machine | Vogatore |
| Stair climber | Stepper |
| Cardio machines (all of them) | Attrezzi cardio |
| The machine (one of them, not a treadmill) | L'attrezzo |
| Incline | Pendenza |
| Finish | Termina |
| Pause the workout, paused | Metti in pausa l'allenamento, in pausa |
| Resume (a workout) | Riprendi |

Loads read `90 kg × 8 reps` (`90 kg × 8 rip.`), a goal `6–8 reps`; the unit is left out only under a title or beside a field that says it, as in the column "last time". Times read `2:30`, durations `46 min`. Italian uses the decimal
comma. Buttons that delete ask first, and say what is lost.
What deletes, discards or disconnects always looks like a button: the shape of the other buttons, with its words in the danger
colour. Never red words alone. By itself on a page it is as wide as the page and as high as the large buttons ("Remove set", "Discard workout",
"Delete routine"); in a row, a toolbar or a panel it has the size of the buttons beside it. If the question it asks has a red
button, its own words are red too. The one exception is the small cross or bin beside a line of a list, in the text colour.
The question is the app's own, never a box of the browser: from the bottom on a phone, in the middle on
a wide page; first the button that names what it does, red when something is lost, then "Back", which has the
keyboard's focus when something is lost. The phone's back means no. After it closes, the focus returns where it was.
An alternative that does nothing is "Back" ("Indietro"), never "Cancel", also in the native pages. Leaving a page keeps what was changed on it.

### Units

One choice in Settings, metric or imperial, belongs to the profile and holds for every number with a unit: loads, bars,
plates and dumbbells, volume, body weight (kg or lb), distances (km or miles), speeds (km/h or mph) and climbs (m or
feet), on the web, the treadmill screens of the apps and the watch. Until it is chosen, metric. Heart rate, energy,
percentages and VO2max are the same in both.

- Everything is stored and computed in SI units (`data-model.md`). A number is converted where it is shown or typed,
  by `web/src/lib/units.ts` only, and never written back because it was shown: changing the choice changes no workout.
- Pounds have quarters when the load is one of them (47.5), else one decimal: 60 kg reads 132.3 lb. A number typed in
  pounds comes back as typed. If the gym has a load that reads the same, that load is meant.
- The English instructions of the catalog are written in pounds and inches: with metric units `web/src/lib/wording.ts` turns their
  measures into round metric ones ("about 30 cm"). The catalog itself does not change.
- The volume of several weeks is shortened from 10,000 on: tonnes (86.4 t) or thousands of pounds (86.4k lb, 190k lb).
- Bars, plates and dumbbells of a gym are written in the unit marked on them, also for who reads the other one: a disc that says 45 lb is
  "45 lb", not "20.41 kg".
- Steps where the gym's loads are not known: 2.5 kg or 5 lb.
- What an assistant wrote one by one in a gym (a leg press, a cable tower, dumbbells of one weight) is listed by name in the page of the gym, each
  with its button to take it away, in place of the box of its kind. Nothing in a gym may be there without being seen.
- The page of a gym begins with a search (`web/src/lib/gear.ts`) that knows equipment and accessories in English and Italian, whatever the language
  of the app. A tap puts one in or takes it out; what has a weight gets its line and the page goes there. A name it does not know is added as an accessory.
- New gym equipment starts from the usual sizes of the unit: a bar of 20 kg or 45 lb.
- The technical treadmill test and the Android pages used without a server stay in metric units.

### Texts of the exercises

The three points (`web/src/lib/howto.ts`), in both languages, saying the same thing:

- How to start, how to move, what to avoid. At most 95 characters each, no full stop at the end. They match what the
  animation shows, equipment and grip included.
- They speak to the reader ("Keep your elbows by your sides", "Tieni i gomiti ai fianchi"), in words understood without
  a dictionary. A muscle or a term of anatomy only when there is no plainer word.
- They are true for a beginner and for an expert: knees follow the toes and may pass them, the back keeps its shape, a
  joint is straight but not locked under a machine, breathe in on the way down and out on the way up.

The full text has one step per line. The database it comes from has mistakes and outdated advice: corrections go in
`backend/scripts/instructions_en.json` and `instructions_it.json`, never by hand in `catalog.json` alone. On a machine
the safety catches are released only once the legs hold the load, and put back before getting out.

| English | Italian |
| --- | --- |
| Handle, rope, bar of a cable | Maniglia, corda, barra |
| Safety catches | Fermi di sicurezza |
| Upper arm | Parte alta del braccio |
| Lifting straps | Lacci da presa (straps) |
| Face away from, side-on to the pulley | Di spalle alla carrucola, di fianco alla carrucola |
| Until you feel the chest stretch | Finché senti il petto allungarsi |

A new or changed text is read by reviewers who did not write it, one for the technique and one for each language.

## Pictures

- The app icon is the 3D man from behind, arms flexed, with the muscles of the back in red-orange on a
  dark tile: the same on the phone, the watch and the installed web app. Notifications and themed icons
  use its silhouette in one colour. It is made by `tools/app-icon/`, never edited by hand.
- A workout is shown by the whole muscle figure, on a tile taller than wide, from the side (front or
  back) where most of its sets went, with the muscles it worked coloured; cardio by the
  icon of its machine, and a workout of one exercise by the icon of that exercise. The figure is never cut. The figure is the man or the woman of the `3d`
  animations, by the sex in the profile or by a choice in the settings, or the drawing for who prefers it. In dark theme its body is dimmed, the worked muscles are not.
- History and Progress keep weights and cardio apart. A workout with both is under both: its cardio is
  listed with the picture and the name of that exercise, its time and distance.
- What was done is listed the same way everywhere: picture, name and day on the left, time and below it
  volume or distance in a column on the right.
- The muscle map, in History and Progress, goes back in time with arrows; the colours fade from one period to the
  next. In Progress it shows a week, 4 weeks, 12 weeks or a year, longer ones as sets per week, and the calendar
  above it chooses the week with a tap and outlines the weeks shown. In History it shows a week, small so that
  the list starts high on a phone; a tap on its title chooses a date, and the list then starts from there with the way
  back to the latest weeks. Cardio has the same panel without the figure. No slider: with years of training a finger covers too many weeks.
- The year of training is a calendar with one square a day, a column a week, darker for more time or volume.
  The four shades split the person's own days into equal groups. Pointing at a day reads it, a tap lists its
  workouts below. A dot marks the days with another activity read from the phone, such as snow or a hike. On a phone it scrolls sideways and starts from today.
  With more than a year of training, arrows turn it a year at a time.
- The page of an exercise shows on a phone its charts first, then strength level, records and sessions. How it is done opens from its
  picture, as in the workout; an exercise never done shows it open.
- Strength then and now names the two sets compared before the percentage. The figure shows how much
  stronger each muscle is, never weaker: a loss is read in the list, in grey.
- Charts are drawn at the size of their column, with the same text and lines everywhere. The week in progress is
  an empty bar: it is not a drop.
- Cardio minutes per week stand beside a dashed line at the recommended 150. A week below it has the same colour.
- An exercise shows the load held for three sets, one row per range of reps, with that of twelve weeks ago; the estimated
  1RM is drawn only when there is no such line yet. "The same for n weeks" is said in grey, it is not a warning.
- Sets per muscle stand beside the average of the four weeks before, or the period before as long as the one shown, with the muscles left out at 0.
- An exercise is shown on a tile by its icon in the style of the figure, else
  by the figure with its muscles, never by a letter when its muscles are known. Its
  animation, on the light stage, shows the main side first, the other on request; until it is loaded the icon stands in its place. On a page less than 900 wide it
  opens from the picture, so the sets have the room; on a wider one it is always beside them.
- A few exercises are done in two ways that look different, such as a lever press on its machine or on the jammer arms of a rack.
  They stay one exercise: two buttons under the animation, named after the equipment and never "home" or "gym", choose the one shown, and
  the choice is remembered for that exercise. Icon and points follow it, loads and records do not change. There is no setting for all.
- A new built-in exercise is added only when the movement changes, not when only the equipment looks different.
- The server can offer two styles of animation, `drawn` and `3d`; the choice belongs to the profile, so
  it is the same on every device.
- The 3D figure is a man or a woman, the same one everywhere: animations, icons, muscle map. The movement, the
  equipment and the colours are the same for both.
- Motion stops at the state it reached, without bouncing; none is needed to understand a page, and
  transitions are off when the system asks for reduced motion.
