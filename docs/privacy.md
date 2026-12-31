# Privacy

*[Italiano](privacy.it.md)* · In force from 30 December 2026

This page is about the liftTracker apps: phone, watch and web page. The developer is the one named on the page of the app in the store. The code is
[public](https://github.com/PolentaLabs/liftTracker), so everything here can be checked.

**In short:** your data stay on your device or on the server you choose. The developer does not receive them through the app. No advertising, no
analytics, nothing sold.

## What the app keeps

- What you write: workouts, routines, gym, exercises, body weight, notes, a name if you want one.
- What you connect: heart rate and wrist movement from the watch, sessions of treadmills and other cardio machines.
- **Health data of the phone, only if you allow it.** On Android the app reads from Health Connect: weight, body fat,
  heart rate, resting heart rate, heart rate variability, VO₂ max, steps, sleep, activities, distance, elevation gain and
  speed. It writes nothing there and does not read the routes of your activities. On iPhone the same rules hold for Apple Health, from which the app
  also reads height, lean mass and energy, and where a workout done with the Apple Watch is saved.

They are used only to show your training to you, to record it, and to hold your heart rate on a machine when you ask for it.

## Where the data are

- **Without a server** everything stays on your device.
- **With a server** the app sends your data to the server you connected, health data only if you allowed them. Whoever runs that server
  keeps them and is the one to ask about them. If the developer runs the server you use, the developer keeps those data for you.
  You decide which people of that server see your workouts.
- The link is encrypted when the address of the server starts with `https`. An address with `http` is meant for your home network only.

## When something goes to others

- **Animations.** Without a server the app downloads them from GitHub, which sees your network address, as with any web page.
  A server downloads them once for everybody, and GitHub sees the address of the server.
- **The assistant,** where a server offers it and only after you agree: your messages, your pictures and the training data needed to answer go
  to Anthropic, which runs the AI. Not your name. Health data only with a second yes.
- **Your coach.** Who you accept as a coach sees your workouts and your health data, writes your routines, and can have an assistant read those data. You read this before
  accepting, and can end it at any time in *People*.
- **Your friends' assistants.** Who you share your workouts with can have an assistant read the exercises and sets you did, without notes or heart rate, to prepare a routine for you or to compare your training with your friend's.
- **A routine you share.** A friend receives it on the server where they are. A link or QR code holds the whole routine, with the name you use in the app: who has it can read
  it, and it cannot be taken back. The page that opens it is on GitHub, which does not receive the routine.
- **An invitation.** With one you get a profile on the server of whoever invites. Whoever runs it sees your name and when you accepted, and keeps your data, as on any server. Others see your workouts only if you show them.
- **An assistant of your own** that you connect to your server reads what you allow it to read.
- **Your own AI, by copy and paste (only in the app without a server).** The app prepares a text with your request, your equipment, your routines and the exercises you have done; body weight, pain, energy and notes only if you
  tick them. The app sends it nowhere: whoever runs the AI where you paste it receives it, under their rules.
- **Voice.** Your phone's own speech service turns your words into text, under its own rules. The app does not record or keep sound.
- **Other systems.** Whoever runs the server can make it send the names of a few events, such as "workout started", with your name there, and copy workouts to a second
  server.
- **A Garmin watch,** only if you connect one: Garmin's app on your phone carries the workout in progress, your routines and the heart rate between watch and liftTracker,
  under Garmin's rules. With an iPhone they pass through your server, and the page where you connect the watch is on GitHub.
- **A Wear OS watch.** When a workout starts, Google Play services on your phone pass on to the watch the request to open liftTracker. It holds nothing about you or the
  workout, which goes from phone to watch over Bluetooth.
- **The store** you installed the app from may give the developer crash reports and numbers of installations, under its own rules.

Health data are never used for advertising, never sold, and never sent to anyone except as written here.

## Permissions on Android

| Permission | Why |
| --- | --- |
| Nearby devices, and location up to Android 11 | Bluetooth with watch, treadmill and sensors. The position is not read |
| Health data | As above, one kind at a time |
| Notifications, exact alarms, vibration | The end of a rest |
| Local network | A server in your home |

## Keeping and deleting

Data stay until you delete them. On the device: *Settings → Data and copies → Delete everything from this device*, or remove the app. On a server: the same page
downloads everything about you and deletes you with all your data, except a gym you shared, which stays for the others; older backup copies go when whoever runs the server deletes them.
Permissions can be withdrawn at any time in the settings of the phone.

The app is not meant for children.

## Questions and changes

Write to the address on the page of the app in the store. For questions without personal data there are also the
[issues](https://github.com/PolentaLabs/liftTracker/issues), which everybody can read. Changes to this page are listed in
[its history](https://github.com/PolentaLabs/liftTracker/commits/main/docs/privacy.md).
