# Videos for the forms

Google wants to see with its own eyes what a sensitive permission is for: how the person switches it on, and what then happens. Four short films, one per form. They are the last thing before the first upload, because the forms block everything else ([permissions.md](permissions.md)).

| | Film | For | Length |
|---|---|---|---|
| 1 | Location while the app is closed | *Location in the background* | about 30 seconds, [Google's wish](https://support.google.com/googleplay/android-developer/answer/9799150) |
| 2 | The permanent connection | *Foreground service, special use* | under a minute |
| 3 | Sharing on and off | *Foreground service, location* | under a minute |
| 4 | SOS without internet | *SMS*, only with `FB_SEND_SMS=true` | under a minute |

**In all of them:** the build that is submitted, both accounts with a licence, in English, light theme, whole screens, no cuts, no music, no text laid over it. Two phones stand next to each other: **A** on the left is Kate, **B** on the right is Tom. Invented people, no real address, no notification of another app.

Words in quotation marks are what the screen says; `node store/tool/console.mjs check` compares them with the app.

## Film 1: location while the app is closed

Before: A has just signed in and stands on the page about the location. B shows the map.

| Seconds | A | B |
|---|---|---|
| 0 | "Your location, even when the app is closed". Nothing moves for 7 seconds, so that the main sentence can be read | map without Kate |
| 7 | "Continue", Android asks, "While using the app" | |
| 11 | second step, "Open settings", on Android's page "Allow all the time", back | |
| 18 | The app is swiped away. The notifications are pulled down: "Your location is shared with 1 person" | |
| 21 | The screen is switched off | Kate's face moves along a street |
| 30 | end | |

The page about the location and Android's question have to be in the film one directly after the other. That is what Google checks first.

## Film 2: the permanent connection

Before: A has stopped the protection, has a lock with a PIN and the ringer on silent.

| | A | B |
|---|---|---|
| 1 | "Menu" > "Protection status" > "Switch the protection on". The notification "Connected to your family" appears | |
| 2 | Locked, screen off | siren page: Kate is chosen, the button is held for 2 seconds |
| 3 | Rings within seconds and lights up: "Tom is calling for you" | shows that Kate's phone rings |
| 4 | "I’m here" | shows that Kate has answered |
| 5 | "Protection status" > "Stop the protection", then "Stop", confirmed with the PIN. The notification is gone | shows that Kate's protection is off |

Step 1 shows how the user switches it on again, step 5 how to end it. By itself the connection starts with the sign-in, and the form says so. Without both steps the film is worth nothing.

## Film 3: sharing on and off

Before: A shares with nobody.

| | A | B |
|---|---|---|
| 1 | "Menu" > "Location sharing": "Nobody sees you" | Kate is not on the map |
| 2 | The switch next to Tom is turned on: "1 person sees you". The notification changes from "Connected to your family" to "Your location is shared with 1 person" | |
| 3 | The app is closed | Kate moves on the map |
| 4 | "Location sharing", the switch next to Tom; on the next page "Off" is already chosen, then "Switch off". The notification says "Connected to your family" again | Kate is gone from the map |

## Film 4: SOS without internet

Before: A has B's number as an emergency contact.

| | A | B |
|---|---|---|
| 1 | Wi-Fi and mobile data are switched off in the quick settings; the bars of the mobile network stay | home screen |
| 2 | "SOS", the red button is held for 2 seconds | |
| 3 | "Sending", after 8 seconds "Text messages sent" | the message arrives: name, time, link to the map |
| 4 | "I’m safe" is held | the message is opened, so that it can be read |

Not in flight mode: that switches the mobile network off as well, and then no SMS goes out either.

## How we make them

The owner has nothing to do with this. Two virtual phones on the PC are enough, because the films show our app and Android and nothing else.

1. Build the store version against the local server (`APP_ENV=development`). There the sign-in codes can be read at `/v1/dev/mail`, so Kate and Tom need no real address.
2. Start two emulators with Android 16 and Google Play, 1080 × 2400, one after the other and only while nothing else builds: `emulator-5554` is A, `emulator-5556` is B. Hold the slot with `bash tool/heavy.sh emulator …`.
3. Set both to English, 100 % battery and an empty status bar (`adb shell settings put global sysui_demo_allowed 1`).
4. Let A walk with a route in *Extended controls > Location*.
5. Emulators can text each other. [Android's page](https://developer.android.com/studio/run/emulator-networking-voice) names the port (5556) as the address, our app wants a whole number: try `+15555215556`, which is what B calls itself. If nothing arrives, film 4 needs two real phones. Never put the message into B by hand, that would be a fake.
6. Record both windows side by side with Windows' own recorder (Win + Shift + R), sound on. Film 2 without sound proves half as much.
7. Upload to YouTube as **unlisted**, not made for children, comments off. Google also takes a file on Google Drive that everybody with the link can open. Uploading puts something online in the owner's name, so ask first.
8. Open each link in a private window before it goes into a form.

If Google objects to the virtual phones, film the same steps with two real ones.

**Titles**

```text max=100
Fambrella: location sharing while the app is closed (for Google Play review)
```

```text max=100
Fambrella: permanent connection for family alerts (for Google Play review)
```

```text max=100
Fambrella: turning location sharing on and off (for Google Play review)
```

```text max=100
Fambrella: SOS by text message without internet (for Google Play review)
```
