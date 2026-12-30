# Sign-in for Google's reviewers

*App content > Sign-in details > Start declaration > + Add new instructions.* Up to five sets, in English. They have to work at any time, from every country and as often as somebody likes; a code by e-mail does not count ([Google's page](https://support.google.com/googleplay/android-developer/answer/15748846)). **A reviewer who cannot get in, or who meets the page that sells and nothing else, is our most likely refusal.** That is why there are two accounts: one that has everything, and one whose free days are over.

- The six digits stand in the server's variable `REVIEW_ACCOUNTS` and in the console, **never here**. Where a set below says *the six digits*, take them from there.
- Each text fits into 500 characters. That is the size of the field as we remember it; Google names none.
- The words in quotation marks are buttons and titles of the app. `node store/tool/console.mjs check --strict` finds those the app no longer uses. **Walk every way once by hand** before sending.
- The form for sensitive permissions has a place of its own for a sign-in: enter set 1 there too.

## Set 1: everything

| Field | |
|---|---|
| Name | `Kate: every feature, nothing to buy` |
| Username | `play@review.fambrella.online` |
| Password | the six digits of this account |

```text max=500
The app signs in with a one-time code. For this address no e-mail is sent and the code never changes. Tap "Start", enter the address, tap "Send code", type the six digits. Please allow all permissions, also location all the time. You are Kate; her account has everything. Tom, the other member, is simulated by our server, so one phone is enough: write SIREN, SOS, ASK or GO into the family chat under "Messages", and Tom does it 15 seconds later. Lock the phone meanwhile to see an alert arrive.
```

## Set 2: the page that sells

| Field | |
|---|---|
| Name | `Kate: free days over, shows the subscription` |
| Username | `play-buy@review.fambrella.online` |
| Password | the six digits of this account |

```text max=500
Sign in as in the first set. Every account starts with 7 days of everything, no card; here they are over, so the app opens with the page of the yearly subscription and "Subscribe". You do not have to buy: the first account has everything. If you do, the same family opens within seconds. Without paying, "SOS" still works, and the gear leads to "Privacy and my data", "Help" and signing out. Members aged 13 to 17 are offered one year, bought once, because a parent can approve that in Google Play.
```

## Set 3: location, SOS, stopping

| Field | |
|---|---|
| Name | `Location, SOS and how to stop them` |
| Username, password | as in set 1 |

```text max=500
"Menu" > "Location sharing" shows who sees you, each with a switch. Close the app: a notification says how many people can see where you are. Write GO into the family chat: Tom moves on the map, leaves one place and arrives at another. SOS: tap "SOS", then hold the red button for 2 seconds. Only Tom is alerted, no emergency service; after 10 seconds he is coming. To end it hold "I’m safe", then unlock the phone. "Menu" > "Protection status" > "Stop the protection" ends location and connection.
```

## Set 4: SOS by text message

Only with `FB_SEND_SMS=true`.

| Field | |
|---|---|
| Name | `SOS by text message without internet` |
| Username, password | as in set 1 |

```text max=500
No phone number is saved in this family, so no message can reach a stranger. To test, add a second phone of yours: "Menu" > "Safety" > "If you press SOS". The number stays on this phone and goes after an hour. Switch off Wi-Fi and mobile data, keep the phone signal, tap "SOS" and hold the red button for 2 seconds. After 8 seconds the phone texts name, time and a map link to that number, and the page says "Text messages sent". The app sends texts only during an SOS and reads none.
```

## Set 5: reporting, blocking, deleting, silent SOS

| Field | |
|---|---|
| Name | `Report, block, delete, silent SOS` |
| Username, password | as in set 1 |

```text max=500
Report a message: "Messages", the family chat, hold a message, "Report". Report a person or block private messages: "Menu", the family's name, Tom, the three dots. Delete the account: "Menu" > "Settings" > "Privacy and my data" > "Delete my account", hand over or delete the family, type "DELETE"; or www.fambrella.online/delete, same digits. The next sign-in sets it up again. Silent SOS: "SOS" > "Silent SOS"; to end it hold the list's name. Inviting is off here; it works with your own address.
```

## What the server does for these accounts

The contract is in `docs/api/core.md`, "Review accounts", the code in `server/src/modules/review`. `tool/sim/accept/28-reviewers.mjs` walks these ways with virtual phones; `bash tool/check.sh family` runs it. When a set changes, it changes too.

- Both accounts have a family of their own called *Our family*, in English. The reviewer is **Kate** (owner), the simulated member **Tom** (adult). He has two days behind him, there are the places *Home* and *Library* in Dublin, one appointment, a shopping list and five messages.
- Tom acts 15 seconds after a word, in any case of letters. `SIREN` rings with the message "Test", `SOS` ends by itself after 2 minutes, `ASK` is "How are you?", `GO` is a walk of 5 minutes. To anything else he answers with these four words, and when a limit is reached, for example the sixth siren within an hour, he says so.
- He answers like a person: "I'm OK" after 8 seconds, a siren and an SOS after 10.
- **No phone number is anywhere in these families**, and none can be saved in Kate's profile. The app sends real text messages in an SOS, and an invented number can belong to somebody. What a reviewer types as an emergency contact is known only to that phone and is forgotten an hour after its last use.
- Several reviewers can be signed in at once. They share one Kate: the location comes from the phone that signed in last, and an alert answered on one phone is over on the others.
- Whatever a reviewer did, the next sign-in finds the family as it was, unless somebody else is testing at that moment. It is also set up again every night.
- `play` has a licence without an end. `play-buy` has a trial that is over from the first moment, and a purchase with a test card counts for it.

## Before every submission

From a phone that is not in our network, with the version Google will get:

1. Sign in with both accounts, once with a wrong code first.
2. `SIREN` with the phone locked and silent: it rings and shows the alert.
3. `SOS`, `ASK`, `GO`: each does what the text says. An SOS of our own: Tom is coming.
4. The second account: the page shows price, period and renewal in the currency of the store, "SOS" opens the red button, the gear leads to help, data and sign-out. Both products have to be active in every country where the app is offered. Google does not say from which country it tests; where they are not sold the page says "The price isn’t available right now", and set 1 is the way in.
5. Set 4 with a second phone of our own.
6. Report a message, block Tom, delete the account, sign in again.
