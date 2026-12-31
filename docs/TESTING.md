# Testing from the outside

`tool/sim/` proves the features the way a family would notice them: virtual phones that speak `docs/api/`, nothing else. The tests were written from the documents alone, without looking at the server's code. When the server behaves differently, that is reported and the test stays as it is. A test is changed only when it judged something the documents do not promise, and the commit says so.

## What there is

| | On GitHub | Here |
|---|---|---|
| Every feature | `bash tool/check.sh family` | `bash tool/heavy.sh node node tool/sim/accept.mjs 5 9` (only these chapters) |
| The licence in the app | part of `family` | `bash tool/heavy.sh flutter node tool/sim/licence.mjs` |
| Many families at once | `bash tool/check.sh load` | not here, it needs the whole PC |
| A new version starts | part of `family` | `bash tool/heavy.sh node node tool/sim/handover.mjs --every 1500` |
| The virtual phones themselves | part of `server` | `node --test tool/sim/test/` |
| The database breaks, a key is changed | part of `server` | `node --test tool/sim/test/broken.test.mjs` |
| A backup is put back, with a family in it | part of `server` | needs Docker: `bash server/scripts/image.sh` |
| A family that lives | | `node tool/sim/family.mjs` |
| A server on the internet | | `REVIEW_CODE=... node tool/sim/far.mjs` |

Only what is committed is checked on GitHub. Whole counts belong there: on a busy PC a test runs out of time for no reason of ours.

## The features

Each test in `tool/sim/accept/` quotes the sentence of [FEATURES.md](FEATURES.md) that it proves, word for word. So whoever changes a sentence there finds out which test spoke of it, and `node tool/sim/accept.mjs --open` lists in a second, without a server, the sentences nobody tests and the quotes that no longer stand there. A chapter without any file is an error.

The table at the end counts:

- **proven**: seen from the outside.
- **on a phone**: a promise that cannot be seen from outside, mostly because only a real phone can keep it, for example that a siren is audible. A few are about the store, our backups or our mail. The reason stands beside each. Nobody has proven these here.
- **not built**: the server does not know the call yet.
- **failed**: with the difference and the last things the phones did. `tool/check.sh` names the file with the whole log.
- **untested**: nobody has written a test.

Chapters 1 to 23 are the features, 0 is signing in, 24 what concerns all of them. 25 is about strangers and people who left, 26 about calls that come twice, 27 tells stories across several features, 30 whole evenings, 28 walks the ways of Google's reviewers in `store/console/reviewer.md`, 29 is the subscription.

Every test has people and a family of its own, and moves the clock of its server: hours pass in seconds. Whatever a test is about, it also fails when a phone was refused something it did by itself, got a notification with a hole in its text, was woken by something that is no emergency, or when a name, a position, a text or a token stands in the server's log.

Two comparisons are worth knowing, because they find what nobody thought of. `accept/compare.mjs` lets two families live through the same and lists every difference one member could see: so somebody who is left out of a silent SOS cannot tell it from a phone that is switched off. And 26 sends every call twice.

A few tests need more than a family, and say so with `alone`: a server of their own (`true`), with other variables (`env`), or by the real clock (`today`), because the scripts in `server/scripts/` cannot be told that it is 2027. There a test can stop the server, put an old copy of the database back or close an account, as we would.

**The long stories (30) keep a diary.** After every step it says for each person what their phones show and whether it rings, and everything else is an error: a word too many, somebody who was forgotten, an alarm in the night. `node tool/sim/accept.mjs 30 --tell` prints it with the real sentences, and is the quickest way to read what a family goes through when grandmother falls, a teenager leaves, or a phone is lost.

## The licence in the app

`tool/sim/licence.mjs` starts the server and beside it a small RevenueCat, which answers in their format and sends signed hooks. Then the data layer of the app itself, `app/test/real/licence_test.dart`, signs in on several phones with one e-mail, buys, runs out, deletes the account and comes back. Without that server the test skips itself, so it stays in the suite of the app. It needs `npm ci` in `server/`, Flutter in the PATH and no key. It does not cover the pages, the native part, the real RevenueCat or Google. `SIM_APP=<folder>` takes the app of another checkout.

## The family that lives

`node tool/sim/family.mjs` starts a server on port 8787 with a family in Istanbul that has seven days behind it, and prints an invitation for a real phone. It goes on with its day and takes commands such as `sos nermin`, `battery can 9` or `trip ayse ev`; `help` lists them. The homes and schools are public places, and the numbers belong to nobody.

`licence mehmet ended` shows what the app looks like when somebody has not paid, on their phone and on all the others. It also works for any address, so for your own phone too.

## What only a phone can show

For the last walk through the whole app. The sentences are those that `family` counts as "on a phone". `<harness.apk>` is the harness of `packages/harness`, and each script has the steps `setup` and `tidy` around the ones named here:

- **alert**: `node packages/fb_alert/tool/prove.mjs <harness.apk> …`
- **core**: `node packages/harness/prove.mjs <harness.apk> …`
- **location**: `node packages/fb_location/tool/prove.mjs <harness.apk> …`
- **app**: the app itself on the phone of `tool/phone.sh`, with `node tool/sim/family.mjs` as its family
- **medicine**: `node tool/sim/on-phone/medicine.mjs <app-debug.apk>`, the finished app with the real server
- **test**: a widget test below `app/test/`. It shows what a page says, so no phone is needed.

All times are UTC, on the virtual phone, from 30 December 2026 on; after midnight the day stands with them. "Right" means every line of that step. The logs and pictures are not in the repository. The fall of a phone, a real SIM and a real night are in [NATIVE.md](NATIVE.md), "Not proven yet".

| | Sentence | Shown by | Last seen |
|---|---|---|---|
| 0 | *Critical*: sound and full screen, silent or not | alert `silent dnd dark` | `dnd` 15:35 right. `silent` 15:50: at full volume, but 2.5 s late, and Android's list of players did not call it an alarm. `dark` 15:52 right, 16:10 not |
| 0 | The page of devices with the new one lit, the banner on the home screen | test `features/settings/devices_test.dart` | no phone needed |
| 1 | Positions older than 5 minutes show their age | test `domain/person_words_test.dart`, app | 20:46 to 20:59 right |
| 2 | The page of a medicine says who is told, no page says that it was forgotten | test `features/meds/hearers_test.dart`; the reminder itself: medicine | no phone needed for the page. The reminder in the finished app: pictures of 31 December 01:34, the written result of that turn is missing |
| 3 | The siren at full volume, silent, Do Not Disturb, with a card | alert `silent dnd awake killed again twice call` | 09:07 to 15:50, right except the 2.5 s above. Never seen: vibration, flashing |
| 3 | Who may sound it is asked in the first minutes | test `features/onboarding/first_minutes_test.dart` | no phone needed |
| 4 | "Danger" shows the emergency number first | test `features/chat/people_test.dart` | no phone needed |
| 5 | Hold for 2 s, letting go cancels | test `core/hold_button_test.dart`, alert `tile`, app | app 20:46 to 20:59 right. `tile` 15:50: the hint for whoever lets go too soon was not found, three times |
| 5 | The emergency number of the country in the dialler | alert `tile` | 15:51 right, above the lock screen |
| 6 | Only what a person does counts | location `unlock nolock person`, `packages/fb_alert/tool/nobody.mjs` | 23:36 right, typing the code too; without a lock screen 31 December 00:59 right. A siren, a medicine and a loud question on a phone nobody touches: 23:33 right |
| 6, 24 | The pages say what counts, and what stopping the protection means | test `features/protection/protection_test.dart` for the second | 6 has no test |
| 13 | A timer without connection says that it did not start | test `features/timers/timers_test.dart` | no phone needed |
| 13 | The pages for leaving, for deleting the account and for deleting the family say that a running timer ends | | no test yet |
| 14 | Impact, countdown, SOS | alert `crash` | 09:41 right, with an invented impact |
| 15 | A silent SOS from the sheet, a tile, the watch, the icon | test `features/sos/silent_sos_test.dart`, alert `shortcuts` | the icon 10:05: the entry is there. Tile and watch never |
| 15 | The phone in danger stays quiet | alert `quiet lockscreen`, location `sos signoutsilent`, core `lockscreen` | 15:34, 21:02 and 23:38 right: nothing the app shows changes on a connected phone. alert `lockscreen` 31 December 06:37 right: the health card lies there as on any other day. core `lockscreen` 17:49 failed, but that phone had never connected |
| 15 | A phone next to the danger gives nothing away before it is unlocked | alert `nearby` | 31 December 04:45 right: dark, still and without a card, later rounds with the sound of an ordinary message, and a touch asks for the lock. Never seen with a watch |
| 15 | The end asks for the phone's lock | test `features/sos/silent_sos_test.dart` | on the phone only for an ordinary SOS, 15:51 right |
| 16 | The health card without unlocking, offline | alert `lockscreen health healthboot` | `lockscreen` 31 December 06:37 right: it can be read each time the phone is lit, also after a message, a siren and during a silent SOS. `health` 06:29: opened and read without internet, in airplane mode and with a SIM, still locked, and there again afterwards. **A call from it is only seen as far as Android's own "Turn off airplane mode to make a call."; with a SIM no call was found at the other end.** `healthboot` 04:42: 2.6 s after a restart it can be read on the phone that nobody has unlocked yet; opening it there is not shown |
| 17 | Who got an SMS, and that nobody knows yet | alert `offline airplane` | 09:10 and 10:04 right, first SMS after 8.2 s |
| 17 | Without the permission the finished message opens, and we never claim that it was sent | alert `byhand` | 31 December 06:33 right: opened, not sent, back, the next person, everybody again, sent, back, and "Haber ver" after the end. In airplane mode nothing is offered, during a silent SOS nothing opens |
| 17 | SMS for nothing else | reading: only `SmsSender.kt` of `fb_alert` sends | |
| 18 | Month and list | test `features/calendar/calendar_test.dart` | no phone needed |
| 21 | The big buttons | test `features/simple/`, app | 20:46 to 20:59 right |
| 22 | The watch | | no script, never seen with a phone |
| 24 | One permission after the other, our own page before the position | test `features/onboarding/first_minutes_test.dart`, app | 20:46 to 20:59, but the position and the notifications had been granted before |
| 29 | The page of the licence, the single year from 13 to 17 | test `features/licence/licence_test.dart`, app | 20:46 to 20:59 with the Test Store: the page, a failed purchase, a running subscription |
| 29 | A phone without connection never locks itself | test `domain/licence_test.dart` | no phone needed |
| 29 | RevenueCat gets a number and nothing else | test `features/licence/revenuecat_shop_test.dart` | no phone needed |

Eight more are not about a phone and stay a matter of reading: what the store does (the price, that it renews itself and is cancelled there, that a teenager cannot take a subscription, that the store keeps the purchase), what Railway keeps and for how long (backups, the log of the calls), what Resend keeps, and how long a report stays with us, which the tests of `server/src/modules/reports` prove.

**What `health` had wrong itself.** It touched a screen that Android had put out again after ten seconds. It looked only at the first lighting of the phone; Android 16 writes a notification out once and shows an icon the next time, so the step did not find a fault that was ours. After a restart it wrote its list of what is on the screen to a folder that is closed until the first unlock, and saw nothing. And `healthboot` looked for a card that the step before had switched off.

### Not shown by anything yet

The most dangerous first. Whoever owns it adds the step; whatever needs a real phone is for the owner's test before the release.

1. **A call from the health card on the locked phone without internet, and the card opened after a restart before anybody has unlocked the phone** (n-alert). Somebody helps an unconscious person and wants to reach the family. Everything before the call is seen.
2. **The siren on a dark, silent, locked phone within a second** (n-alert). `dark` after its last fault, and `silent` on a computer that has nothing else to do: 2.5 s may be the computer.
3. **A silent SOS sends nothing to a watch** (n-alert, native, n-widget): a real watch. On the phones it is seen; only core `lockscreen` is still to come.
4. **An SOS on a phone whose protection is stopped and that saves battery** (n-alert). `stopped` holds the button in the open app, on the widget and on the lock, and then looks for three minutes at the dark phone. Nobody has seen it run.
5. **The watch with a real phone** (wear, n-widget): SOS by holding, silent SOS, the alarm on the wrist.
6. **A whole night on a table, and the battery rules of the makers**: a real phone.
7. **A real impact, and two weeks of rides without a false one**: a real phone.
8. **A purchase in Google Play that reaches the server**, and its end (f-settings, server): a real phone and an account of a tester.
9. **The first start with every permission refused** (f-family): on the phone it was only seen with the position and the notifications granted.
10. The hint for whoever lets go of the tile too soon (n-alert): found once, 10:01, and four times not. Vibration and flashing of the siren: a real phone.
11. The page that switches inactivity on says that nobody can tell who used the phone (f-safety): the sentence is there, a test is not.
12. The pages for leaving and deleting say that a running safety timer ends (f-safety): a widget test is enough.

## A server on the internet

`node tool/sim/far.mjs` lives with the simulated member of the family that Google's testers get, for a day if nobody stops it: it opens the app, asks for a siren, a question, an SOS and a walk, calls for help itself, and says in the end how long everything took, what never arrived and how often the connection was closed. It needs the code of that account in `REVIEW_CODE`, and never runs while a shop is testing, because all testers share that family.

## Load

200 families with five members, all on their way at once, as often as real phones report. One GitHub machine carries the database, the server and all phones on 4 processors, so these numbers compare one version with another and do not promise anything about Railway.

| 30 December 2026, half / 95 % under | 4681cd16 | again | a8568b2d | again |
|---|---|---|---|---|
| **a call that does nothing**, 95 % under | 35 ms | 6 ms | 27 ms | 14 ms |
| a position | 88 / 733 ms | 11 / 250 ms | 103 / 720 ms | 19 / 427 ms |
| the configuration of a phone | 381 / 658 ms | 209 / 371 ms | 552 / 937 ms | 315 / 565 ms |
| opening the app | 30 / 487 ms | 13 / 57 ms | 43 / 366 ms | 18 / 235 ms |
| a message on the other phone | 27 / 278 ms | 11 / 73 ms | 47 / 293 ms | 15 / 157 ms |
| a siren on the other phone | 32 / 301 ms | 13 / 143 ms | 41 / 303 ms | 17 / 151 ms |
| an SOS on the other phone | 248 / 659 ms | 148 / 502 ms | 143 / 818 ms | 69 / 502 ms |
| the whole call of an SOS, half under | 287 ms | 167 ms | 485 ms | 181 ms |
| processors the server used | 0.71 | 0.40 | 0.81 | 0.53 |

75 to 80 calls a second, up to 460 MB, 3 of 20 database connections, no deadlock. After a restart of 2 to 4 seconds all 1000 phones were back within 18. In the second half of the job 5,000 phones only hold their connection: 21 KB each, and all are back 20 seconds after a restart.

**Two runs of the same code differ by a factor of two**, because GitHub's machines do. The call that does nothing shows how fast the machine was, and everything else follows it. So only what differs more than that, or what is compared within one run, says something about the code.

**What these four say about an SOS.** Between the two versions the alarm learned to leave before everything else that follows the call. Within each run that is plain to see: the other phone rings after a third of the whole call (143 of 485, 69 of 181 ms), before it was after nearly all of it (248 of 287, 148 of 167 ms). The slowest 5 % did not get faster: half a second on the better machine, before and after. There were 32 to 92 alarms in a run, so these 5 % are two to five of them.

**The one processor that Node can use gives way first**, far before the database. On the better machines the server still keeps up with twice as many calls (113 and 117 a second), and at four times as many a position waits for seconds. On the slower ones that begins at twice as many.

## A new version starts

`tool/sim/handover.mjs` starts a second server beside the first, with something in front of them that behaves like Railway: new requests go to the new one as soon as it answers, 5 seconds later the old one is told to stop, and what is connected stays connected. From before the change until 25 seconds after it, a family calls for help every half second: an SOS that Mehmet answers with "Geliyorum", an SOS that reaches nobody, a siren that Zeynep answers. With `--edge both` new connections go to either of the two while both run, because Railway does not say what it does in those seconds; the numbers were the same. It fails when something never arrives or an alarm rings twice.

| from the tap to the other phone, the slowest | before, 3 runs | now, 5 runs |
|---|---|---|
| an SOS | 9.5 s | 0.8 s |
| "Geliyorum" on the phone in danger | 5.7 s | 1.0 s |
| that nobody was reached, after the 10 seconds | 6.1 s | 1.9 s |
| a siren | 9.5 s | 1.0 s |
| **a phone without connection**, half under | 10.6 s | 1.3 s |
| a phone without connection, slowest | 19.9 s | 1.6 s |

30 December 2026 on GitHub's machines, 687401f0 and 2558cc78 to a8568b2d. Nothing was lost before either, because everything is stored until a phone confirms it, but a quarter of all these messages came late (78 of 327; now none of 552). The phones are 240 virtual ones on the same machine; in a mobile network the time to connect comes on top.

## Contract questions

Sentences in `docs/` that can be read in two ways, or that no call can fulfil, are collected here with the smallest fix. Decided ones move into the contract and disappear from this list.

None open. The first 60 were settled in "Settle what the contract left open".
