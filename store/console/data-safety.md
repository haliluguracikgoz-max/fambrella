# Data safety

*App content > Data safety.* What people read on Google Play under "Data safety", and what Google compares with the app, the privacy policy and the libraries inside. One form covers all versions and tracks; a wrong one can stop updates or take the app down ([Google's page](https://support.google.com/googleplay/android-developer/answer/10787469)). The internal test alone does not need it.

Written for the store build: `FB_HEALTH=false`, `FB_PLUS=true`. Other builds: [5](#5-other-builds).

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

- Railway (server) and Resend (e-mail) work for us as service providers.
- What goes to the family or to emergency contacts goes there because the person chose it, after a text of ours that says so.

*Processed ephemerally?* **No** for every type. *Required or optional?* and *Why?* are in the table.

## 3. Data types

Tick exactly these. *Functionality* means **App functionality**, *Account* means **Account management**.

| Group | Type | Required? | Why | What it is |
|---|---|---|---|---|
| Location | Approximate location | optional | Functionality | circle of 1.5 km, for whoever is shown that |
| Location | Precise location | optional | Functionality | live position, places, trips, timer, SOS, history |
| Personal info | Name | required | Functionality, Account | first name for the family |
| Personal info | Email address | required | Functionality, Account, **Developer communications** | sign-in, invitations, SOS by e-mail, news about terms and security |
| Personal info | User IDs | required | Functionality, Account | our own number of the account |
| Personal info | Phone number | optional | Functionality | for calls and the SOS by SMS |
| Personal info | Other info | required | Functionality, Account | language, time zone, role in the family (one of them says "13 to 17"), relation |
| Financial info | Purchase history | optional | Functionality | Google's receipt for the plan |
| Messages | Other in-app messages | optional | Functionality | family chat, private messages |
| Photos and videos | Photos | optional | Functionality | the profile photo, nothing else |
| Audio files | Voice or sound recordings | optional | Functionality | voice messages |
| Calendar | Calendar events | optional | Functionality | our own shared calendar; the phone's calendar is not read |
| Contacts | Contacts | optional | Functionality | emergency contacts picked one by one; name or address of somebody invited |
| App activity | App interactions | required | Functionality | last use as a sign of life, what was read |
| App activity | Other user-generated content | optional | Functionality | lists, notes, names of places, reports |
| App activity | Other actions | required | Functionality | answers, SOS, sirens, timers, trips, unlocking and movement as a sign of life |
| App info and performance | Diagnostics | required | Functionality, **Analytics** | battery, ringer, connection, protection status, model, versions, errors on our server |
| Device or other IDs | Device or other IDs | required | Functionality, **Fraud prevention, security, and compliance** | our own number of the installation; IP address in the server's log for up to 30 days |

Three answers that look odd and are right:

- **Location is optional**, although it is the heart of the app: everybody can refuse the permission or switch each person off, and the rest still works. If the review objects, change it to *required*. That costs nothing.
- **Analytics** only because Google counts finding and repairing errors as analytics. There is no analytics library and no advertising in the app.
- **Contacts** although `READ_CONTACTS` is absent: what a person picks and saves is stored on our server.

## 4. Not ticked, and why

| Type | Why not |
|---|---|
| Address | a place is a name and a point on the map; no postal address is asked for |
| Payment info | Google Play handles the payment, we see only the receipt |
| Health info, Fitness info | the store build has no health features; steps are not counted, "on foot" comes from the speed |
| SMS or MMS | the app sends its SMS from the phone, reads none, and no text reaches our server |
| Emails, Videos, Music, Files and docs | not touched |
| In-app search history, Web browsing, Installed apps | there is no search that leaves the phone, no browser, no list of apps |
| Crash logs | a diary on the phone, never sent |
| Advertising ID | not in the bundle |

## 5. Other builds

| Build | Change |
|---|---|
| `FB_HEALTH=true` | add **Health and fitness > Health info**: optional, Functionality |
| `FB_PLUS=false` | leave out *Purchase history* |
| `FB_SEND_SMS=false` | nothing changes |

## 6. How long we keep it

The form does not ask, reviewers do. The same as in the [privacy policy](https://www.fambrella.online/en/privacy):

| Data | Kept |
|---|---|
| Location history | 48 hours; with Fambrella Plus 30 days, and 3 days of grace after it ended |
| Last known position | until there is a newer one, 30 days at most, with and without the plan |
| Activity of the family, notifications, voice messages | 90 days |
| Check-ins, their answers, safety timers | 30 days |
| What was removed from calendar and lists | 180 days at most, hidden |
| State of the phone | only the latest, until it signs out |
| Reports | 90 days after we closed them, a year at most |
| Sign-in codes, invitations | 10 minutes, 48 hours |
| Server logs with IP address, e-mails at Resend | 30 days |
| Backups | 90 days at most |
| Everything else | until the person deletes it or the account; photo and voice files go within a day |

## 7. Before every release

1. Read the merged manifest and the list of libraries of the release build. A new library can send data of its own, and the form answers for it too.
2. Compare table 3 with the [privacy policy](https://www.fambrella.online/en/privacy).
3. After the first time, export the form as CSV and keep it next to this file. It holds no personal data and can be imported again.
