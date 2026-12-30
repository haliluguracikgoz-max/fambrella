# Data safety

*App content > Data safety.* What people read on Google Play under "Data safety", and what Google compares with the app, the privacy policy and the libraries inside. One form covers all versions and tracks; a wrong one can stop updates or take the app down ([Google's page](https://support.google.com/googleplay/android-developer/answer/10787469)). The internal test alone does not need it.

Written for the store build: `FB_HEALTH=false`, `FB_BILLING=true`. Other builds: [5](#5-other-builds).

## 1. Overview and security

| Question | Answer |
|---|---|
| Does the app collect or share any of the listed data types? | **Yes** |
| Is all collected data encrypted in transit? | **Yes.** An SMS goes through the carrier and does not count against this |
| How do people create an account? | **Username and other authentication**: e-mail address and a one-time code, no password* |
| Link to delete the account | `https://www.fambrella.online/delete` |
| Can some data be deleted without deleting the account? | **Yes**, `https://www.fambrella.online/delete#part`* |
| Independent security review, other badges | **No** |

\* Wording from memory. Google's pages do not list these questions word for word, so take the option that means the same.

## 2. Collected or shared

**Everything below is *Collected*, nothing is *Shared*.** By Google's own definitions neither of these is sharing:

- Railway (server), Resend (e-mail) and RevenueCat (purchases) work for us as service providers, on our instructions and for nobody else.
- What goes to the family or to emergency contacts goes there because the person chose it, after a text of ours that says so.

*Processed ephemerally?* **No** for every type. *Required or optional?* and *Why?* are in the table.

## 3. Data types

Tick exactly these. *Functionality* means **App functionality**, *Account* means **Account management**.

| Group | Type | Required? | Why | What it is |
|---|---|---|---|---|
| Location | Approximate location | required | Functionality | the country that RevenueCat reads from the IP address, which nobody can switch off; a circle of 1.5 km, for whoever is shown that |
| Location | Precise location | optional | Functionality | live position, places, trips, timer, SOS, history |
| Personal info | Name | required | Functionality, Account | first name for the family |
| Personal info | Email address | required | Functionality, Account, **Developer communications** | sign-in, invitations, SOS by e-mail, news about terms and security |
| Personal info | User IDs | required | Functionality, Account | our own number of the account, and the licence code: made from the e-mail address, does not reveal it, is all that RevenueCat knows of a person |
| Personal info | Phone number | optional | Functionality | for calls and the SOS by SMS, and to which of the saved numbers one went |
| Personal info | Other info | required | Functionality, Account | language, time zone, role in the family (one of them says "13 to 17"), relation |
| Financial info | Purchase history | required | Functionality | product, price, dates and number of the purchase, from Google Play through RevenueCat; start of the free days |
| Messages | Other in-app messages | optional | Functionality | family chat, private messages |
| Photos and videos | Photos | optional | Functionality | the profile photo, nothing else |
| Audio files | Voice or sound recordings | optional | Functionality | voice messages |
| Calendar | Calendar events | optional | Functionality | our own shared calendar; the phone's calendar is not read |
| Contacts | Contacts | optional | Functionality | emergency contacts picked one by one; name or address of somebody invited |
| App activity | App interactions | required | Functionality | last use as a sign of life, what was read |
| App activity | Other user-generated content | optional | Functionality | lists, notes, names of places, reports |
| App activity | Other actions | required | Functionality | answers, SOS, sirens, timers, trips, unlocking and movement as a sign of life |
| App info and performance | Diagnostics | required | Functionality, **Analytics** | battery, ringer, connection, protection status, model, versions, errors on our server; how Google's payment component is working |
| Device or other IDs | Device or other IDs | required | Functionality, **Fraud prevention, security, and compliance** | our own number of the installation; IP address in the server's log for up to 30 days |

Five answers that look odd and are right:

- **Precise location is optional**, although it is the heart of the app: everybody can refuse the permission or switch each person off, and the rest still works. If the review objects, change it to *required*. That costs nothing.
- **Purchase history is required**, because after seven days nobody gets on without a purchase.
- **Analytics** only because Google counts finding and repairing errors as analytics. There is no analytics or advertising library of ours in the app. **Google's own payment component** (Play Billing) reports to Google how it is working, with model, Android version, language, country and kind of connection, without an advertising ID. We read that in its source and have not measured it. No page of Google says whether it has to be declared; what it sends is *Diagnostics*, and that is ticked.
- **Contacts** although `READ_CONTACTS` is absent: what a person picks and saves is stored on our server.
- **RevenueCat's own table** proposes *Analytics* for *Purchase history* as well, because its dashboard counts sales. We look at our own sums there and at nobody's behaviour. Tick it only if that changes.

## 4. Not ticked, and why

| Type | Why not |
|---|---|
| Address | a place is a name and a point on the map; no postal address is asked for |
| Payment info | Google Play takes the payment, we never see card or account |
| Health info, Fitness info | the store build has no health features; steps are not counted, "on foot" comes from the speed |
| SMS or MMS | the app sends its SMS from the phone and reads none. No text reaches our server, only to which of the saved numbers one went; those are declared under *Contacts* and *Phone number* |
| Emails, Videos, Music, Files and docs | not touched |
| In-app search history, Web browsing, Installed apps | there is no search that leaves the phone, no browser, no list of apps |
| Crash logs | a diary on the phone, never sent |
| Advertising ID | **not used**. The library `play-services-ads-identifier` lies in the bundle, because RevenueCat brings it, but the permission `AD_ID` does not, and reading it is switched off |

If somebody asks why *Firebase* appears among the libraries: `firebase-encoders` and `datatransport` are helpers of Google's payment component. No Firebase product and no Firebase project is used.

## 5. Other builds

| Build | Change |
|---|---|
| `FB_HEALTH=true` | add **Health and fitness > Health info**: optional, Functionality |
| `FB_BILLING=false` | leave out *Purchase history*; no RevenueCat, no payment component |
| `FB_SEND_SMS=false` | nothing changes |

## 6. How long we keep it

The form does not ask, reviewers do. The same as in the [privacy policy](https://www.fambrella.online/en/privacy) and in `docs/FEATURES.md`:

| Data | Kept |
|---|---|
| Location history | 30 days, for everybody |
| Last known position | until there is a newer one, 30 days at most |
| An SOS with the positions during it | 90 days after it began |
| Arrivals and departures, activity of the family, notifications, voice messages | 90 days |
| Check-ins, their answers, safety timers, trips, sirens | 30 days |
| What was removed from calendar and lists | 180 days at most, hidden |
| State of the phone | only the latest, and 90 days after it signed out |
| Reports | 90 days after we closed them, a year at most |
| Sign-in codes | 10 minutes |
| Invitations, with the name or address in them | valid for 48 hours, deleted 30 days later |
| Licence: the code, the dates, the numbers of the purchases | 12 months after the free days or the paid time have ended, also when the account is deleted |
| Server logs with IP address, e-mails at Resend | up to 30 days |
| Backups of the database | up to 30 days |
| Everything else | until the person deletes it or the account; photo and voice files go within a day |

**When an account is deleted** nearly everything goes at once. Never say that nothing stays. What stays, and for how long, is the list in `docs/FEATURES.md`, "Across all features": that they have left (7 days), what belongs to the family or to others, reports, the licence, backups (up to 30 days), the marks which make sure that a backup brings no deleted account back (35 days), sent mails and logs (30 days). The page `/delete` says the same. RevenueCat and Google Play keep the purchase by their own rules, and deleting the account does not cancel the subscription.

## 7. Before every release

1. Read the merged manifest and the list of libraries of the release build. A new library can send data of its own, and the form answers for it too. Look for `AD_ID` each time RevenueCat's library is updated.
2. Compare table 3 with the [privacy policy](https://www.fambrella.online/en/privacy).
3. After the first time, export the form as CSV and keep it next to this file. It holds no personal data and can be imported again.
