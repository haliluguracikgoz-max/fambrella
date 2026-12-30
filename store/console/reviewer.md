# Sign-in for Google's reviewers

*App content > Sign-in details > Start declaration > + Add new instructions.* Up to five sets, in English. They have to work at any time, from every country and as often as somebody likes; a code by e-mail does not count ([Google's page](https://support.google.com/googleplay/android-developer/answer/15748846)). **A reviewer who cannot get in is our most likely refusal.**

- The six digits stand in the server's variable `REVIEW_ACCOUNTS` and in the console, **never here**. Where a set below says *the six digits*, take them from there.
- Each text fits into 500 characters. That is the size of the field as we remember it; Google names none.
- The words in quotation marks are buttons and titles of the app. `node store/tool/console.mjs check --strict` finds those the app no longer uses. **Walk every way once by hand** before sending.
- The form for sensitive permissions has a place of its own for a sign-in: enter set 1 there too.

## Set 1: everything, with the paid plan

| Field | |
|---|---|
| Name | `Kate: all features, paid plan active` |
| Username | `play@review.fambrella.online` |
| Password | the six digits of this account |

```text max=500
The app signs in with a one-time code. For this address no e-mail is sent and the code never changes. Tap "Start", enter the address, tap "Send code", type the six digits. Please allow all permissions, location all the time included. You are Kate. The other member, Tom, is simulated by our server, so one phone is enough: write one word into the family chat under "Messages" and Tom acts 15 seconds later. The words are SIREN, SOS, ASK and GO. Lock the phone meanwhile to see how the alert arrives.
```

## Set 2: without the plan

| Field | |
|---|---|
| Name | `Kate: free, shows the purchase page` |
| Username | `play-free@review.fambrella.online` |
| Password | the six digits of this account |

```text max=500
Sign in as in the first set. This family has no paid plan, so "Menu" > "Fambrella Plus" shows the purchase page. You do not have to buy anything to review the app: the first account has the plan already. The only difference is how far the location history goes back, 48 hours here and 30 days with the plan. SOS, sirens, live location, check-ins and chat are the same in both.
```

## Set 3: location, SOS, stopping

| Field | |
|---|---|
| Name | `Location, SOS and how to stop them` |
| Username, password | as in set 1 |

```text max=500
"Menu" > "Location sharing" shows who sees you, with a switch for each person. Close the app: a notification says how many people can see where you are. Write GO to Tom: he moves on the map, leaves one place and arrives at another. SOS: tap "SOS", the first time "Skip practice", then hold the red button for 2 seconds. Only Tom is alerted, no emergency service. Hold "I’m safe" to end it. "Menu" > "Protection status" > "Stop protection" ends location and connection; it asks for the phone's lock.
```

## Set 4: SOS by text message

Only with `FB_SEND_SMS=true`.

| Field | |
|---|---|
| Name | `SOS by text message without internet` |
| Username, password | as in set 1 |

```text max=500
No phone number is saved in this family, so no message can reach a stranger. To test, add a second phone of yours: "Menu" > "Safety" > "If you press SOS". Switch off Wi-Fi and mobile data, keep the phone signal, tap "SOS" and hold the red button for 2 seconds. After 8 seconds the phone sends name, time and a map link to that number, and the page says "Text messages are out". The app sends texts only for an SOS or a crash and reads none.
```

## Set 5: reporting, blocking, deleting, silent SOS

| Field | |
|---|---|
| Name | `Report, block, delete, silent SOS` |
| Username, password | as in set 1 |

```text max=500
Report a message: "Messages", the family chat, hold a message, "Report". Report or block a person: "Menu", the family's name at the top, Tom, the three dots. Delete the account: "Menu" > "Settings" > "Privacy and my data" > "Delete my account", or without the app at www.fambrella.online/delete. The next sign-in sets this family up again. Silent SOS: "SOS" > "Silent SOS"; a page explains it before it starts. Inviting is switched off here, because all reviewers share this family.
```

## What has to be true on the server

The contract is in `docs/api/core.md`, "Review accounts". For the texts above it also needs:

- [ ] Both families are called *Our family*. The reviewer is **Kate** (owner), the simulated member **Tom** (adult). Language English, everything else as in [the pictures](../screenshots/plan.md): Tom has two days of history, there are the places *Home* and *Library*, one appointment, one list and a few messages.
- [ ] **No phone number anywhere in these two families.** The app sends real text messages in an SOS, and an invented number can belong to somebody.
- [ ] Several reviewers can be signed in at once, on several phones and from any country.
- [ ] Tom answers a word he does not know with the four words, so nobody gets stuck.
- [ ] Whatever a reviewer did (deleted the account, left the family, removed Tom, switched everything off), the next sign-in finds the family as it was. Once a night it is set up again anyway.
- [ ] Reports from these families are marked, so that nobody is woken up by them.

## Before every submission

From a phone that is not in our network, with the version Google will get:

1. Sign in with both accounts, once with a wrong code first.
2. `SIREN` with the phone locked and silent: it rings and shows the alert.
3. `SOS`, `ASK`, `GO`: each does what the text says.
4. The purchase page of the second account shows both prices.
5. Set 4 with a second phone of our own.
6. Report a message, block Tom, delete the account, sign in again.
