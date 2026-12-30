# Permissions and services

*App content > Sensitive app permissions*, *Foreground service permissions*, *Full-screen intent permission*. The forms appear once a bundle with these permissions is uploaded, in the internal test too, and until they are answered **nothing else of the app can be changed** ([Google's page](https://support.google.com/googleplay/android-developer/answer/9214102)). So have the [videos](videos.md) ready before the first upload.

Why we answer like this: [`docs/PLAY.md`](../../docs/PLAY.md) 6.1 to 6.12. Each text fits into 500 characters, the size of these fields as we remember it; Google names none. **One feature per form: that is Google's rule.**

| Form | Answer | Video |
|---|---|---|
| [Location in the background](#1-location-in-the-background) | live sharing within the family, only that | 1 |
| [Precise location](#2-precise-location) | *Live tracking*, *Area specific actions* | none asked |
| [Service, special use](#3-foreground-service-special-use) | typed by hand | 2 |
| [Service, location](#4-foreground-service-location) | *User-initiated location sharing* | 3 |
| [Full-screen intent](#5-full-screen-intent) | no | none |
| [SMS](#6-sms) | *Physical safety/emergency alerts to send SMS* | 4 |

There is no form for exact alarms, calls, the battery exemption, Do Not Disturb and the microphone.

## 1. Location in the background

*Sensitive app permissions > Location permissions.* The rest of the page follows [this text of Google](https://support.google.com/googleplay/android-developer/answer/9799150).

**Main purpose of the app**

```text max=500
Fambrella is a family safety app. Members share their location with each other on a map; sharing works both ways, and each person chooses for every other member: precise, approximate or off. When somebody starts an SOS, the whole family is alerted at once. When somebody needs help or does not answer "How are you?", their close contacts are told first. It also has a family chat, a shared calendar and lists. People can only join with an invitation from an admin of the family.
```

**The one feature that needs it, and why**

```text max=500
Live location sharing with family members. Whoever joins chooses with whom to share; the others read at once whether the new member can see them, and can change it. Two people who share see each other on a map, also while the phone is in a pocket and the app is closed. Whoever you look for is usually not using the app, so location only while it is open would show an old place or nothing. A notification says how many people can see you. Everybody can switch off each person at any time.
```

Do not add arrivals, SOS or trips. Several features in this form are a reason of their own for a refusal; the permission is then granted for the whole app anyway.

## 2. Precise location

**Which features need `ACCESS_FINE_LOCATION`?** Tick *Live tracking* and *Area specific actions*. Not *One time location sharing*: Google's answer to that is the location button. An SOS sends the position again and again until it is over, so it belongs to live tracking.

**Why is approximate location or the location button not enough?**

```text max=500
Family members have to find each other: which building, which side of the road. Approximate location covers about 3 square kilometres. It cannot show that, and it cannot notice arrival at a place with a radius of 100 to 1,000 metres. The location button gives a position once, while live sharing runs for hours with the app closed. Users can still grant approximate location only; the app works with it and says what is missing. They can also show any member just an approximate circle.
```

If the form offers more time: not needed.

## 3. Foreground service: special use

**Use case**, typed by hand

```text max=100
Permanent connection for emergency alerts within a family
```

**What the service does**

```text max=500
Keeps one connection to our server open, so that an SOS, a siren or a check-in from the family reaches this phone also when the app is closed and the screen is off, and the sender sees within 10 seconds whether it rings or cannot be reached. It starts when the user signs in, shows an ongoing notification and ends when the user stops it under "Protection status" or signs out. No other type fits: it is not a transfer, uses no external device, and must also run while the user shares no location.
```

**If the system starts it later**

```text max=500
An SOS or a siren from a family member arrives minutes late, when help may be needed at once.
```

**If the system interrupts it**

```text max=500
The phone does not ring in an emergency. The family sees that this phone cannot be reached and has to find another way.
```

Only with `FB_SPECIAL_USE=true`.

## 4. Foreground service: location

**Use case:** *Background Location Updates: User-initiated location sharing*

**What the service does**

```text max=500
The user shares the location with family members. While the app is closed, the service sends the position, so that these people see it on their map. The ongoing notification says how many people can see it. It ends when the user stops protection or signs out, and when sharing is off for everybody and no trip, safety timer or SOS is running. Arrivals are noticed with the geofencing API; the service never runs for them alone.
```

**If the system starts it later**

```text max=500
The family sees an old position and may go to the wrong place.
```

**If the system interrupts it**

```text max=500
The position no longer changes. The app shows how old it is, so that nobody takes it for the current one.
```

## 5. Full-screen intent

Is the core of the app setting an alarm, or receiving calls? **No**, neither. The person allows it in the phone's settings, and without it every alert comes as a notification with the same buttons.

## 6. SMS

Only with `FB_SEND_SMS=true`. *Sensitive app permissions > SMS and Call Log.* Tick **Physical safety/emergency alerts to send SMS** and nothing else ([Google's list](https://support.google.com/googleplay/android-developer/answer/10208820)). Permission: `SEND_SMS`.

**Why the app needs it**

```text max=500
Core feature: SOS, started by the user, or by the phone after a car crash or when "I need help" does not reach our server. If the server does not answer within 8 seconds, no phone in the family rings within 20 seconds or nobody reacts within 3 minutes, the app texts name, time and a map link to family and emergency contacts. If only some phones ring, the others get it. Without internet only SMS gets through; a person in danger may be unable to press send. The app reads no SMS.
```

**How reviewers can see it:** the text of [set 4](reviewer.md#set-4-sos-by-text-message).

If Google refuses, build with `FB_SEND_SMS=false`: the finished message then opens in the phone's own app. The listing has its own line for that (`node store/tool/listing.mjs build --sms=off`), the website its own switch.

## 7. If Google asks

Answers to the questions that are likely. They go into a reply to the review or into an appeal, never into a form.

**Why is the app exempt from battery optimization?**

```text max=1000
Fambrella is a safety app for families. It has to receive an SOS or a siren from a family member within seconds, also in Doze. The Android documentation lists family safety apps among the acceptable uses of this exemption. The app explains why before it asks, asks once, and goes on working with delays if the user declines.
```

**Why an own connection instead of Firebase Cloud Messaging?**

```text max=1000
For two reasons. First, whoever sends an SOS has to see within seconds whether the other phone really rings, and a phone that can no longer be reached has to be noticed, so that somebody else is alerted. Second, the alert comes straight from our own server and passes through no push service of another company. The connection starts when the user signs in and shows an ongoing notification, and the user can stop it at any time under "Protection status".
```

**Is this a monitoring app?**

```text max=1000
No. Everybody decides for every other member whether that person sees them, and can see who does. Sharing works both ways: whoever switches somebody off no longer sees that person either. There are three exceptions, all started by the person themselves or, after a car crash, by their phone: during an SOS the whole family sees where they are, on a trip the chosen followers, and when a safety timer runs out the chosen people. Nobody can turn sharing on, lock it or hide it on another person's phone, and that includes parents. While location is shared, a notification says so and names the number of people. Before joining a family, the app tells the invited person who invites them and what the others will see. Everybody can switch off single people or everything, and stop the app's protection altogether. The app is not made for watching children or employees, so it does not carry the isMonitoringTool flag.
```

**What does the role "Age 13–17" do?**

```text max=1000
The app is made for people from 13 on. A parent or guardian confirms when somebody of 13 to 17 is invited. Admins can change this member's safety settings, close contacts, emergency contacts and phone number, switch on the view with big buttons and end a loud SOS. After the 7 free days this member is offered one year, paid once, which a parent can approve in Google Play, and no subscription. The member reads what admins may do before joining and is told about every change. They switch their location on and off themselves, for their parents too: the admins are then told, and the member reads that before confirming. Nobody can switch on their location, read their private messages or stop their protection from afar.
```

**What does the silent SOS hide?**

```text max=1000
A silent SOS is for a person in danger who must not be noticed while asking for help. Only the person holding the phone can start it. Started in the app, a page explains it first; from the quick-settings tile or the app icon it starts without opening anything. The phone makes no sound, and in the app the screen shows what looks like an ordinary shopping list, in which the first three ticks mean sent, seen, someone is coming. The person chooses beforehand who gets it. Family members who were left out are not told: for them the phone looks as if it had lost its connection until it is over, because the danger can come from somebody in the family. Our terms, the privacy policy and the help say to everybody that in an emergency a member can choose who in the family is told. Nobody is located or recorded without knowing it.
```

**Why does the app come back during an SOS after it was stopped in Android's list of active apps?**

```text max=1000
Only while an SOS is running. The person who started it ends it in the app: with "I’m safe" and the phone's own lock, or in a silent SOS on its page. Whoever else holds the phone could otherwise cut off a call for help with two taps, and the family would believe that it had ended. So an exact alarm starts the app again within 90 seconds, and the SOS goes on until it is ended, or for 12 hours at most. At any other time the service does not start again by itself after "Stop" in that list: one quiet notification asks whether it shall. In the app the user can stop the service under "Protection status".
```

**Is the SMS used to locate somebody?**

```text max=1000
No. The app sends a text message only during an SOS: one that the user started, one that the phone started after a car crash, or one that follows "I need help" when our server does not answer. It goes out when the server cannot be reached or has nobody to tell, when a family member's phone does not ring or when nobody reacts within 3 minutes. Nobody can ask for a position by SMS. The app neither reads nor receives text messages.
```

**Is the inactivity check a health feature?**

```text max=1000
No. If it is switched on, the app asks whether a member is all right when their phone has not been used or moved for some hours, and tells first the close contacts and then the family when there is no answer. Every member can switch it on for themselves; for teenagers and older members an admin can do it too, and the member is told. It measures nothing about the body, counts no steps and draws no medical conclusion.
```

**What still works when somebody has not paid?**

```text max=1000
Every account has 7 days with everything. After that it needs a yearly subscription. Without one, the SOS button still works and reaches the family as before, and an SOS or a siren from the family still rings on this phone, because nobody should go unheard for want of a payment. The connection to our server stays open for exactly that. Whatever was running already, such as a trip or a safety timer, runs to its end. Everything else stops: after that no location is collected unless an SOS is running, no "How are you?" arrives, and reminders end. The phone and its notification say plainly that the app is off, and the family reads the same without a word about money, so that nobody relies on protection that is not there. Signing out, help, the export of all data, leaving the family and deleting the account need no payment.
```

**Can the notification about the location be read on the lock screen?**

```text max=1000
It exists the whole time while location is shared, has its icon in the status bar and says with how many people. It may be shown on the lock screen. If the user has switched on the emergency card for the lock screen, newer Android versions show that card there and our notification as an icon below it; one swipe opens it.
```

No page of Google asks for more than that the notification exists while the app is running, and that rule is meant for monitoring apps; none mentions the lock screen ([PLAY.md](../../docs/PLAY.md) 6.7).
