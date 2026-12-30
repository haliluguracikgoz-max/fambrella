# Permissions and services

*App content > Sensitive app permissions*, *Foreground service permissions*, *Full-screen intent permission*. The forms appear once a bundle with these permissions is uploaded, in the internal test too, and until they are answered **nothing else of the app can be changed** ([Google's page](https://support.google.com/googleplay/android-developer/answer/9214102)). So have the [videos](videos.md) ready before the first upload.

Why we answer like this: [`docs/PLAY.md`](../../docs/PLAY.md) 6.1 to 6.12. Each text fits into 500 characters, the size of these fields as we remember it; Google names none. **Nothing here may be cut into the form in another order: one feature per form, that is Google's rule.**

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
Fambrella is a family safety app. Members who agreed to share see each other on a map, and the family is alerted at once when one of them starts an SOS, needs help or does not answer. It also has a family chat, a shared calendar and lists. People can only join with a personal invitation. Location sharing is mutual, and each person chooses for every other member: precise, approximate or off.
```

**The one feature that needs it, and why**

```text max=500
Live location sharing with chosen family members. Both people agree to share; then each sees the other's current position on a map, also while the other phone is in a pocket and the app is closed. Whoever you look for is usually not using the app at that moment, so location only while the app is open would show an old place or nothing. An ongoing notification says that location is shared and how many people can see it. Everybody can switch it off for each person at any time.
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
Keeps one connection to our server open, so that an SOS, a siren or a check-in from the user's family arrives within seconds even when the phone sleeps, and the sender sees at once whether the phone rings or cannot be reached. The user turns protection on, sees it as an ongoing notification and can stop it at any time under "Protection status". No other type fits: it is not a transfer, uses no external device, and must also run while the user shares no location.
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
The user turns on location sharing with chosen family members. While the app is closed, the service sends the position, so that these people see it on their map. The ongoing notification says how many people can see it. It ends when the user switches sharing off or stops protection. Arrivals and departures use the geofencing API and not this service.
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
Core feature: SOS. When a user starts an SOS, or a car crash is detected, and the phone has no internet, the app sends a text message with name, time and a map link to the user's emergency contacts and family. A family member whose phone does not ring within 20 seconds gets it too. There is no other way: without internet only SMS gets through, and a person in danger may not be able to press send in another app. SMS is never used to locate, invite or verify anybody. The app reads none.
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
For two reasons. First, whoever sends an SOS has to see within seconds whether the other phone really rings, and a phone that can no longer be reached has to be noticed, so that somebody else is alerted. Second, data about an emergency in a family should not pass through another company. The user turns the service on, always sees it as a notification and can stop it at any time.
```

**Is this a monitoring app?**

```text max=1000
No. Everybody shares their location by their own choice and sees who can see them. Sharing is mutual, so nobody can look at another person without being seen in return. Nobody can turn sharing on, lock it or hide it on another person's phone, and that includes parents. While location is shared, an ongoing notification says so and names the number of people. Before joining a family, the app tells the invited person who invites them and what the others will see. Everybody can switch off single people or everything, and stop the app's protection altogether. Adults share with each other in the same way; the app is not made for watching children or employees, so it does not carry the isMonitoringTool flag.
```

**What does the role "Age 13–17" do?**

```text max=1000
The app is made for people from 13 on. A parent or guardian confirms when somebody of 13 to 17 is invited. Admins can help this member with the safety settings and the emergency contacts and can end a loud SOS, and the purchase page is not shown. The member reads all of this before joining and is told about every change. They switch their location on and off themselves, for their parents too: the admins are then told, and the member reads that before confirming. Nobody controls their phone from afar.
```

**What does the silent SOS hide?**

```text max=1000
A silent SOS is for a person in danger who must not be noticed while asking for help. Only the person holding the phone can start it. A page explains it before it starts: the phone makes no sound, and if it was started in the app, the screen shows what looks like an ordinary shopping list, in which the first three ticks mean sent, seen, someone is coming. The person chooses beforehand who gets it. Our terms, the privacy policy and the help say openly that in an emergency a member can choose who in the family is told. The app never locates or records anybody without their knowledge.
```

**Is the SMS used to locate somebody?**

```text max=1000
No. The app sends a text message only after an SOS that the user started or a car crash that the phone detected, and only when the internet or the other phone does not answer. Nobody can ask for a position by SMS. The app neither reads nor receives text messages.
```

**Is the inactivity check a health feature?**

```text max=1000
No. If a member wants it, the app asks whether they are all right when their phone has not been used or moved for some hours, and tells the family when there is no answer. It is a check-in for people of any age. It measures nothing about the body, counts no steps and draws no medical conclusion.
```
