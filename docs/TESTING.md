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

Chapters 1 to 23 are the features, 0 is signing in, 24 what concerns all of them. 25 is about strangers and people who left, 26 about calls that come twice, 27 tells stories across several features, 28 walks the ways of Google's reviewers in `store/console/reviewer.md`, 29 is the subscription.

Every test has people and a family of its own, and moves the clock of its server: hours pass in seconds. Whatever a test is about, it also fails when a phone was refused something it did by itself, got a notification with a hole in its text, was woken by something that is no emergency, or when a name, a position, a text or a token stands in the server's log.

Two comparisons are worth knowing, because they find what nobody thought of. `accept/compare.mjs` lets two families live through the same and lists every difference one member could see: so somebody who is left out of a silent SOS cannot tell it from a phone that is switched off. And 26 sends every call twice.

## The licence in the app

`tool/sim/licence.mjs` starts the server and beside it a small RevenueCat, which answers in their format and sends signed hooks. Then the data layer of the app itself, `app/test/real/licence_test.dart`, signs in on several phones with one e-mail, buys, runs out, deletes the account and comes back. Without that server the test skips itself, so it stays in the suite of the app. It needs `npm ci` in `server/`, Flutter in the PATH and no key. It does not cover the pages, the native part, the real RevenueCat or Google. `SIM_APP=<folder>` takes the app of another checkout.

## The family that lives

`node tool/sim/family.mjs` starts a server on port 8787 with a family in Istanbul that has seven days behind it, and prints an invitation for a real phone. It goes on with its day and takes commands such as `sos nermin`, `battery can 9` or `trip ayse ev`; `help` lists them. The homes and schools are public places, and the numbers belong to nobody.

`licence mehmet ended` shows what the app looks like when somebody has not paid, on their phone and on all the others. It also works for any address, so for your own phone too.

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
