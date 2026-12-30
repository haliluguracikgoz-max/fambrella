# Fambrella website

Home page, help, privacy policy, terms, account deletion, the invite page `/i/<CODE>` and the files that let phones open our links in the app. Seven languages. No framework, no packages, no cookies except the chosen language, nothing loaded from other hosts.

> **The legal texts are drafts.** They were written with care from the sources, but no lawyer has read them. See [Legal texts](#legal-texts) for what has to be filled in, confirmed and kept.

## Run and check

Node 24 or newer, nothing to install.

```bash
npm start          # http://localhost:4173, or PORT
npm run dev        # the same, restarts after a change
npm test           # languages, redirects, invites, account deletion, headers, escaping, texts of every build, logical CSS
npm run check      # walks through every page: links, anchors, security headers, other hosts, size
npm run check -- https://www.fambrella.online      # the same for a running site
```

With `VNU_JAR` set to the `vnu.jar` of the npm package `vnu-jar` (needs Java), `npm run check` also validates the HTML of every page. It reads the variables below, so `FB_HEALTH=false npm run check` walks through the site of a build without health features.

## Addresses

Turkish lives at the root, the other languages under their code.

| Page | Turkish | Others | Without a language |
|---|---|---|---|
| Home | `/` | `/en/` | |
| Help | `/yardim` | `/en/help` | `/help` leads to the reader's language; the app opens it |
| Privacy | `/gizlilik` | `/en/privacy` | `/privacy` |
| Terms | `/kosullar` | `/en/terms` | `/terms` |
| Account deletion | `/hesap-sil` | `/en/delete-account` | `/delete-account`, `/delete` |
| Invite | | | `/i/<CODE>`, in the reader's language |

- The first visit to `/` goes to the browser's language, or to English if we do not have it. A choice from the list is remembered in the cookie `lang` for a year.
- `?lang=de` picks a language on any page. Use it for links from the app, e-mails and the store.
- The KVKK notice has its own anchor: `/gizlilik#kvkk`. Every answer of the help has one too, the same in all languages: `/help#code` opens the answer about the sign-in code.
- Account deletion works without the app and without a script: see [Deleting an account](#deleting-an-account).
- `/.well-known/assetlinks.json`, `/.well-known/apple-app-site-association` (once a team id is set), `/robots.txt`, `/sitemap.xml`, `/healthz`.

## Variables

| Name | Meaning | If missing |
|---|---|---|
| `PUBLIC_URL` | Address of this site, `https://www.fambrella.online` | Railway's address, kept out of search engines |
| `API_BASE` | Address of the API, without `/v1` | The invite page shows the code without names; the form for deleting an account names the support address |
| `PLAY_URL` | Store page of the app | "Coming soon on Google Play" |
| `ASSETLINKS_SHA256` | SHA-256 fingerprints of the signing certificates, separated by commas: all three signing keys of Google Play (`docs/PLAY.md`), and the upload key for builds of our own | An empty list; Android then opens our links in the browser |
| `APPLE_TEAM_ID` | Ten characters, for iOS | The file for iOS is not served |
| `CONTROLLER_NAME`, `CONTROLLER_ADDRESS` | The data controller in the privacy policy. Personal, so set them on the service and never in this repository | A marked gap in the text |
| `SUPPORT_EMAIL` | The address on every page for questions, requests and reports | `support@fambrella.online` |
| `FB_HEALTH`, `FB_BILLING`, `FB_SEND_SMS`, `LICENCE_ALARMS` | `false` takes a part of the app off this site: see [What the released app contains](#what-the-released-app-contains) | The part is there |
| `PORT` | Set by Railway | 4173 |

Texts and pages are read once at the start, so a changed variable needs a restart, which Railway does by itself.

**Best value for `API_BASE`** is the API's private address on Railway (`http://api.railway.internal:<port>`). The page passes the visitor's address on in `x-real-ip`, the header the API reads. Through the public address Railway replaces that header, and all visitors of the website would share one limit.

## What the released app contains

Google Play reads this site next to the app and refuses an app when the two do not match (`docs/PLAY.md`, 2.6 and 10). So the switches of the app's build that readers can notice (`docs/NATIVE.md`, "Build switches") exist here too, with the same names and the same default. Give the service the values of the released build:

| Variable | `false` means |
|---|---|
| `FB_HEALTH` | Nothing about medicines, the health card, mood or health data on any page. The caregiver is called "helper" |
| `FB_BILLING` | Fambrella is free and nothing is sold: no price, no subscription, no RevenueCat |
| `FB_SEND_SMS` | The app opens the finished SMS, and one tap sends it |

`LICENCE_ALARMS` is a variable of the API and has to be the same here. With `closed` the texts say that SOS and siren do not work without a subscription either; otherwise that one can still send an SOS and hears those of the family.

In the texts, `{{#health}}…{{/health}}` stands around what goes with the switch, `{{^health}}…{{/health}}` around what stands there instead, and `"only": "health"` drops an entry in JSON. `billing`, `alarms` and `sms` work the same. The tests read every combination in every language and look for words that should be gone (`test/words.js`).

The price stands in two places, `price` in `home.json` and `{#price}` in `help.md`; both say that the price in Google Play counts. The terms name no figure. The names of buttons and rows about the subscription are those of the app (`design/lib/licence-words.mjs`).

Two sentences are the same in the app, in the store text and here, word for word (`docs/PLAY.md`, 5.1 and 6.7): the location disclosure (`mutual.note` in `home.json` and the first paragraph of `#location` in `privacy.md`), and "In an emergency a member can choose who in the family is told." (`help.md`, `privacy.md` and `terms.md`).

## Deleting an account

The page has a form, as Google Play wants a way without the app. The address for the Play Console is `https://www.fambrella.online/delete`; it leads to the reader's language, and `/delete-account` does the same.

| Step | Asks the API | Next |
|---|---|---|
| Address | `POST /v1/auth/otp` | the page for the code |
| Code | `POST /v1/auth/delete` | done, or 409 with the families the person owns |
| Families | the same with `families: 'delete'` | done |

The server of this site talks to the API, not the browser. Address and code travel from step to step in the form itself; nothing is stored, logged or put into an address. Only the page for the code may stay in the browser's own memory, so that people find it again when they come back from their mail; it holds the address and no code. Only forms sent from this site are read, and one visitor gets twelve tries a minute. The words are in `content/<code>/form.json`, and the line `{{form}}` in `delete.md` says where the form stands.

## Deploy

**The server first, then the website.** The form for deleting an account needs `POST /v1/auth/delete`. A server that does not know it still sends the code, and then the form can only name the support address. The invite page works with either.

Railway service `web`, Dockerfile, region Amsterdam, health check `/healthz`. It has 15 seconds to finish what is running before it is stopped (`drainingSeconds`; Railway's own value is 0), because a step of deleting an account may take twelve. From the root of the repository:

```bash
railway up site --path-as-root --project <id> --environment production --service web
```

If the service is connected to GitHub instead, set its root directory to `/site` and the watch pattern to `/site/**`.

## Where things are

| Folder | |
|---|---|
| `content/<code>/` | All texts of a language. `site.json`, `home.json`, `invite.json`, `form.json`, and in Markdown the help and the three legal texts |
| `src/pages/` | HTML of the pages |
| `src/styles/` | CSS. Only logical properties (`inline-start`, never `left`), so Arabic mirrors by itself |
| `src/canopy.js` | Geometry of the umbrella |
| `public/` | Logo files, fonts and the one small script that copies the invite code |

**Texts.** Turkish is the master. The server refuses to start if a language lacks a key, a placeholder, a section, a list item or a table row that Turkish has, so change all seven together. A new language needs an entry in `src/languages.js` and a folder in `content/`.

**Help.** In `help.md` every `##` is a group and every `###` a question. The id of a question stands on its answer, so that a link to it opens it.

**The date of the terms** (`updated` in `terms.md`) is the version that the app sends when somebody accepts them (`app/lib/domain/session/consent.dart`). A new text gets a new date in both places; a test compares them.

**Logo.** The files in `public/brand/` have the names they have in `brand/`: `logo/` for the marks, `export/web/` for icons and link previews. For a new logo, copy the files over; nothing else changes.

**Fonts.** Figtree and IBM Plex Sans Arabic, both under the SIL Open Font License (`public/fonts/OFL-*.txt`), cut down to the letters we need. Arabic pages load both, all others only Figtree. A language with new letters needs a new cut with `tool/fonts.py`.

## Legal texts

The Turkish texts are binding; the translations say so at the top.

### To fill in

- [ ] `CONTROLLER_NAME` and `CONTROLLER_ADDRESS` on the Railway service.
- [ ] Somebody reads `support@fambrella.online` every day: every page names it, and we promise an answer within 30 days.
- [ ] A representative in the EU (GDPR article 27), if the app is offered there. Add them to the section `controller` of `privacy.md` in all languages.
- [ ] Sign Railway's data processing agreement. Those of Resend and RevenueCat apply automatically. RevenueCat works with the EU's standard contractual clauses and is not on the list of the EU-US Data Privacy Framework, so the policy names only Railway and Resend there.

### For a lawyer to confirm

1. KVKK article 9: the basis for hosting with Railway, sending e-mail with Resend and checking purchases with RevenueCat, all companies in the USA. The text names the transfer openly and claims no safeguard for Türkiye. For the EU it names the standard contractual clauses for all three, and the EU-US Data Privacy Framework only for Railway and Resend: RevenueCat is not on that list.
2. The KVKK notice stands in a section of its own, `#kvkk`. The Board wants it apart from the privacy policy and from any consent: the app has to show it by itself, with "okudum ve anladım", and ask for the explicit consent for health data separately.
3. Children: consent of a parent or guardian, the age limits of each country (in France somebody under 15 and a parent agree together, which matters for health data), and whether the Turkish rules for social network providers (Law 5651, under 15) can apply to a closed family app.
4. GDPR: a data protection impact assessment is probably needed, a data protection officer probably not.
5. Subscription: open-ended and paid yearly, since a fixed term may not renew by itself in Türkiye. Refunds: the terms promise nothing of their own, they name the rules of Google Play, the rights the law gives and, for the EU, the 14 days to withdraw. Whether that is enough in Türkiye (14 days for distance contracts) and Brazil (7 days), the refund of unused time if the service ends, and the withdrawal form and button the EU asks for, when the purchase goes through Google Play. Purchases by somebody under 18 with the consent of a parent, and the single year that is sold to people of 13 to 17, because at Google a parent can approve a purchase inside an app but no subscription. That a code made from the e-mail address and the dates stay for 12 months after the account is deleted, on the ground of legitimate interest. In Germany: whether a contract may renew by a whole year (BGB § 309 no. 9), and whether the site needs a button to cancel (§ 312k). And that most of a safety app stops when nobody pays.
6. "The Turkish text is binding" towards consumers in the EU, and the courts and arbitration committees named in the terms.
7. The wording on what we answer for. It excludes nothing; it says that the app is no emergency service and that alerts can fail.
8. What a site or a seller has to show: an "Impressum" that is easy to find in Germany and Austria, the legal notice and a consumer mediator in France, the seller's details for the subscription. The site names only `CONTROLLER_NAME`, `CONTROLLER_ADDRESS` and the support address.
9. Rules of the UK, the USA, Brazil (the policy names GDPR and KVKK, not the LGPD), Switzerland and the Arab countries were not looked at. In Brazil a law for the protection of minors online (Lei 15.211/2025, "ECA Digital") has been in force since March 2026: whether it covers a family app like this one is open.

### What the app and the server must keep, because the texts promise it

The texts follow `docs/` and the server as of commit f77d433f, where `docs/FEATURES.md` ("The subscription") and `docs/SCREENS.md` (`licence/…`) describe the subscription. `git diff f77d433f -- docs server/src` shows what may have to be changed here since.

- Someone who shares with nobody is not located, except during an SOS, a trip or a safety timer they started. A trip ends by itself 3 hours after the expected arrival, an SOS after 12 hours.
- Whoever sets up a family is 18 or older; people from 13 to 17 join by invitation, with the permission of a parent or guardian.
- The card on the lock screen shows the emergency contacts, and close contacts in the places left up to three.
- Health details only after a separate explicit consent, which can be withdrawn in the app. Then all health records go, also the past doses of medicines deleted earlier. Whoever leaves a family leaves no health records there. Whoever adds a child confirms that they are the parent or guardian; who said so and when is kept as long as the child is in the family.
- An account deleted in the app or on this website is gone at once, or as soon as an SOS that is still running is over, together with the messages it sent. What stays is the list in `docs/FEATURES.md`, "Across all features", and nothing else; `privacy.md` {#retention} and `delete.md` {#kept} say the same: that they left, with the name, for 7 days; the name or the phone number in what belongs to others, as long as it is kept for them (numbers that got an SMS stand in the SOS of somebody else); what is on its way to another phone, 5 days; reports without the name, but with what was reported. Shared places, appointments, list entries and medicines entered for somebody else stay, without the name. Backups of the database are gone after 30 days at the latest: Railway keeps the daily ones for 6 days and the weekly ones for 27, and there must be no monthly ones. Photos and recordings go at once and have no backup, because a bucket at Railway has none; whoever adds one has to change both pages. Only a photo or recording that was reported is copied into the database. A record that an account was deleted or suspended, a family left, a role changed, somebody left out of a silent SOS or the consent for health data taken back stays for 35 days, longer than any backup: only the time and random ids (`server/src/core/restored/markers.ts`).
- Location history: 30 days for everybody. The last known position: until a newer one arrives, 30 days at most. Voice messages, arrivals, feed and the list of notifications: 90 days. Past doses: 400 days. Invitations: until 30 days after they ran out. An SOS with its route: 90 days after it began. Sirens, trips, questions with their answers and safety timers: 30 days. What was removed from the calendar and the lists: hidden, 180 days at most. What was reported to us: 90 days after the report was closed, a year at most. Of a device only the last state, and for 90 days after it signed out.
- That a member can choose who is told in an emergency is said to everybody; what somebody chose is shown to nobody else, not even that they chose. The file with one's own data says to everybody that it holds nothing about the silent SOS and about reports by others.
- Somebody reads reports and support mails every day; what concerns the safety of a child comes first. The account of whoever asks for or shares sexual abuse of children, or approaches a child for it, is closed at once and reported to the authorities.
- Whoever is alerted by an SOS also gets an e-mail, with a link that opens in Google Maps. So Resend sees the location of somebody in an SOS, and so does Google when the link is tapped; the policy says both.
- Every account has its own licence, tied to its e-mail address, children's accounts too: 7 days free once per address and without a card, then a yearly subscription from Google Play. We keep a code made from the address with a secret, the dates and the number of a purchase; all of it stays for 12 months after the free days or the paid time ended, also when the account is deleted.
- The subscription starts on the day it is bought, free days that are left are lost. The single year, for people from 13 to 17 and for whoever pays for a second person with the same Google Play account, costs the same, does not renew and starts when the free or paid days that are left are over. RevenueCat gets that code and never a name or an address, Google a code made from it. Google Play and RevenueCat keep the purchase by their own rules, and the policy says so. RevenueCat works on our behalf, though, and deletes nobody by itself: after the 12 months somebody has to delete the customer there, and nothing does it yet.
- What stays open without a licence is what the terms say in `#price`: signing in, export, leaving a family, deleting the account, help and, unless `LICENCE_ALARMS=closed`, sending an SOS and hearing the alarms of the family. Sounding a siren on another phone needs the subscription. The family sees that Fambrella is off on that phone; the app does not say why.
- The permanent notification about the location can be read on the lock screen; it says with how many people, never a name.
- An account that is suspended after a report keeps its SOS, position, reminders and alerts.
- When somebody signs in on a new device, their other devices are told at once.
- Logs hold no positions, messages, health data or e-mail addresses. Railway keeps every request for 30 days with IP address, path and kind of device, Resend every mail for 30 days with the address. The path of a map tile tells which part of the map somebody looked at; Railway keeps it for 30 days with the IP address, and the policy says so.
- There is no analytics or advertising in the app that we use. Google's own billing library brings `com.google.android.datatransport` and tells Google how it is working, with the phone's model, Android version, language, country and kind of connection, without an advertising id. The policy says so where `FB_BILLING` is on.
- Contacts, text messages, call list and pictures on the phone are not read. Steps are not counted. The microphone runs only while a voice message is recorded.
- The names and ways in the app: "Menü > Ayarlar > Gizlilik ve verilerim" with "Verilerimi indir" and "Hesabımı sil"; and the screen "Koruma durumu", where the protection can be stopped. Names of screens, buttons and roles are the app's own (`app/l10n`), in all seven languages. The owner of a family hands it over to a grown-up member or deletes it first.
- 30 days' notice before the service or the terms change for the worse or end, and money back for unused time.

Before the iPhone app ships, Apple's push service has to be named in the section `processors` of `privacy.md`: there our server cannot reach the phones by itself.

What Google Play needs outside this site is in `docs/PLAY.md`.
