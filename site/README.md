# Fambrella website

Home page, privacy policy, terms, account deletion, the invite page `/i/<CODE>` and the files that let phones open our links in the app. Seven languages. No framework, no packages, no cookies except the chosen language, nothing loaded from other hosts.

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
| Privacy | `/gizlilik` | `/en/privacy` | `/privacy` leads to the reader's language |
| Terms | `/kosullar` | `/en/terms` | `/terms` |
| Account deletion | `/hesap-sil` | `/en/delete-account` | `/delete-account`, `/delete` |
| Invite | | | `/i/<CODE>`, in the reader's language |

- The first visit to `/` goes to the browser's language, or to English if we do not have it. A choice from the list is remembered in the cookie `lang` for a year.
- `?lang=de` picks a language on any page. Use it for links from the app, e-mails and the store.
- The KVKK notice has its own anchor: `/gizlilik#kvkk`.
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
| `SUPPORT_EMAIL` | The address on every page for questions, requests and reports | `destek@fambrella.online` |
| `FB_HEALTH`, `FB_PLUS`, `FB_SEND_SMS` | `false` takes a part of the app off this site: see [What the released app contains](#what-the-released-app-contains) | The part is there |
| `PORT` | Set by Railway | 4173 |

Texts and pages are read once at the start, so a changed variable needs a restart, which Railway does by itself.

**Best value for `API_BASE`** is the API's private address on Railway (`http://api.railway.internal:<port>`). The page passes the visitor's address on in `x-real-ip`, the header the API reads. Through the public address Railway replaces that header, and all visitors of the website would share one limit.

## What the released app contains

Google Play reads this site next to the app and refuses an app when the two do not match (`docs/PLAY.md`, 2.6 and 10). So the switches of the app's build that readers can notice (`docs/NATIVE.md`, "Build switches") exist here too, with the same names and the same default. Give the service the values of the released build:

| Variable | `false` means |
|---|---|
| `FB_HEALTH` | Nothing about medicines, the health card, mood or health data on any page. The caregiver is called "helper" |
| `FB_PLUS` | No paid plan, no subscription, 48 hours of history for everybody |
| `FB_SEND_SMS` | The app opens the finished SMS, and one tap sends it |

In the texts, `{{#health}}…{{/health}}` stands around what goes with the switch, `{{^health}}…{{/health}}` around what stands there instead, and `"only": "health"` drops an entry in JSON. `plus` and `sms` work the same. The tests read every combination in every language and look for words that should be gone (`test/words.js`).

Two sentences are the same in the app, in the store text and here, word for word (`docs/PLAY.md`, 5.1 and 6.7): the location disclosure (`mutual.note` in `home.json` and the first paragraph of `#location` in `privacy.md`), and "In an emergency a member can choose who in the family is told." (`privacy.md` and `terms.md`).

## Deleting an account

The page has a form, as Google Play wants a way without the app. The address for the Play Console is `https://www.fambrella.online/delete-account`; the shorter `/delete` leads there too.

| Step | Asks the API | Next |
|---|---|---|
| Address | `POST /v1/auth/otp` | the page for the code |
| Code | `POST /v1/auth/delete` | done, or 409 with the families the person owns |
| Families | the same with `families: 'delete'` | done |

The server of this site talks to the API, not the browser. Address and code travel from step to step in the form itself; nothing is stored, logged or put into an address. Only the page for the code may stay in the browser's own memory, so that people find it again when they come back from their mail; it holds the address and no code. Only forms sent from this site are read, and one visitor gets twelve tries a minute. The words are in `content/<code>/form.json`, and the line `{{form}}` in `delete.md` says where the form stands.

## Deploy

Railway service `web`, Dockerfile, region Amsterdam, health check `/healthz`. It has 15 seconds to finish what is running before it is stopped (`drainingSeconds`; Railway's own value is 0), because a step of deleting an account may take twelve. From the root of the repository:

```bash
railway up site --path-as-root --project <id> --environment production --service web
```

If the service is connected to GitHub instead, set its root directory to `/site` and the watch pattern to `/site/**`.

## Where things are

| Folder | |
|---|---|
| `content/<code>/` | All texts of a language. `site.json`, `home.json`, `invite.json`, `form.json`, and the three legal texts in Markdown |
| `src/pages/` | HTML of the pages |
| `src/styles/` | CSS. Only logical properties (`inline-start`, never `left`), so Arabic mirrors by itself |
| `src/canopy.js` | Geometry of the umbrella |
| `public/` | Logo files, fonts and the one small script that copies the invite code |

**Texts.** Turkish is the master. The server refuses to start if a language lacks a key, a placeholder, a section, a list item or a table row that Turkish has, so change all seven together. A new language needs an entry in `src/languages.js` and a folder in `content/`.

**Logo.** The files in `public/brand/` have the names they have in `brand/`: `logo/` for the marks, `export/web/` for icons and link previews. For a new logo, copy the files over; nothing else changes.

**Fonts.** Figtree and IBM Plex Sans Arabic, both under the SIL Open Font License (`public/fonts/OFL-*.txt`), cut down to the letters we need. Arabic pages load both, all others only Figtree. A language with new letters needs a new cut with `tool/fonts.py`.

## Legal texts

The Turkish texts are binding; the translations say so at the top.

### To fill in

- [ ] `CONTROLLER_NAME` and `CONTROLLER_ADDRESS` on the Railway service.
- [ ] The mailbox `destek@fambrella.online` must exist and be read: every page names it, and we promise an answer within 30 days. `docs/PLAY.md` names `support@fambrella.online`; if that is the one, set `SUPPORT_EMAIL`.
- [ ] A representative in the EU (GDPR article 27), if the app is offered there. Add them to the section `controller` of `privacy.md` in all languages.
- [ ] Sign Railway's data processing agreement. Resend's applies automatically.

### For a lawyer to confirm

1. KVKK article 9: the basis for hosting with Railway and sending e-mail with Resend, both in the USA. The text names the transfer openly and claims no safeguard for Türkiye.
2. The KVKK notice stands in a section of its own, `#kvkk`. The Board wants it apart from the privacy policy and from any consent: the app has to show it by itself, with "okudum ve anladım", and ask for the explicit consent for health data separately.
3. Children: consent of a parent or guardian, the age limits of each country (in France somebody under 15 and a parent agree together, which matters for health data), and whether the Turkish rules for social network providers (Law 5651, under 15) can apply to a closed family app.
4. GDPR: a data protection impact assessment is probably needed, a data protection officer probably not.
5. Subscription: open-ended and paid monthly or yearly, since a fixed term may not renew by itself in Türkiye. The 14-day refund, the refund of unused time and the EU's withdrawal button for purchases made through Google Play. And that Fambrella Plus pauses when the buyer's phone has not confirmed the purchase for 40 days, although a year may be paid for.
6. "The Turkish text is binding" towards consumers in the EU, and the courts and arbitration committees named in the terms.
7. The wording on what we answer for. It excludes nothing; it says that the app is no emergency service and that alerts can fail.
8. What a site or a seller has to show: an "Impressum" that is easy to find in Germany and Austria, the legal notice and a consumer mediator in France, the seller's details for the paid plan. The site names only `CONTROLLER_NAME`, `CONTROLLER_ADDRESS` and the support address.
9. Rules of the UK, the USA, Brazil, Switzerland and the Arab countries were not looked at. In Brazil a law for the protection of minors online (Lei 15.211/2025, "ECA Digital") has been in force since March 2026: whether it covers a family app like this one is open.

### What the app and the server must keep, because the texts promise it

The texts follow `docs/` and the server as of commit 98afd3e. `git diff 98afd3e -- docs server/src` shows what may have to be changed here since.

- Someone who shares with nobody is not located, except during an SOS, a trip or a safety timer they started. A trip ends by itself 3 hours after the expected arrival, an SOS after 12 hours.
- Whoever sets up a family is 18 or older; people from 13 to 17 join by invitation, with the permission of a parent or guardian.
- The card on the lock screen shows the emergency contacts, and close contacts in the places left up to three.
- Health details only after a separate explicit consent, which can be withdrawn in the app. Then all health records go, also the past doses of medicines deleted earlier. Whoever leaves a family leaves no health records there. Whoever adds a child confirms that they are the parent or guardian; who said so and when is kept as long as the child is in the family.
- An account deleted in the app or on this website is gone at once, or as soon as an SOS that is still running is over, together with the messages it sent and with what the feed and the notifications of others say about the person. Only one entry of the feed stays, for 90 days: that they left, with name and role. Shared places, appointments and list entries stay, without the name. Backups are overwritten within 90 days.
- Location history: 48 hours, with Fambrella Plus 30 days; 3 days after Plus has ended, whatever is older than 48 hours goes. The last known position: until a newer one arrives, 30 days at most. Voice messages, arrivals, feed and the list of notifications: 90 days. Past doses: 400 days. Invitations: until 30 days after they ran out. An SOS with its route: 90 days after it began. Sirens, trips, questions with their answers and safety timers: 30 days. What was removed from the calendar and the lists: hidden, 180 days at most. What was reported to us: 90 days after the report was closed, a year at most. Of a device only the last state, until it signs out.
- That a member can choose who is told in an emergency is said to everybody; what somebody chose is shown to nobody else, not even that they chose. The file with one's own data says to everybody that it holds nothing about the silent SOS and about reports by others.
- Somebody reads reports and support mails every day; what concerns the safety of a child comes first. The account of whoever asks for or shares sexual abuse of children, or approaches a child for it, is closed at once and reported to the authorities.
- Whoever is alerted by an SOS also gets an e-mail, with a link that opens in Google Maps. So Resend sees the location of somebody in an SOS, and so does Google when the link is tapped; the policy says both.
- Purchases as in `docs/api/core.md`: the buyer's phone brings Google's record of the purchase, and our server asks Google nothing. Google gets from us only a code for the family, without names. The family sees who bought the plan. Fambrella Plus counts for 40 days after the last confirmation and comes back with the next one.
- An account that is suspended after a report keeps its SOS, position, reminders and alerts.
- When somebody signs in on a new device, their other devices are told at once.
- Logs hold no positions, messages, health data or e-mail addresses.
- Contacts, text messages, call list and pictures on the phone are not read. Steps are not counted. The microphone runs only while a voice message is recorded.
- The names and ways in the app: "Menü > Ayarlar > Gizlilik ve verilerim" with "Verilerimi indir" and "Hesabımı sil"; and the screen "Koruma durumu", where the protection can be stopped. Names of screens, buttons and roles are the app's own (`app/l10n`), in all seven languages. The owner of a family hands it over to a grown-up member or deletes it first.
- 30 days' notice before the service or the terms change for the worse or end, and money back for unused time.

Before the iPhone app ships, Apple's push service has to be named in the section `processors` of `privacy.md`: there our server cannot reach the phones by itself.

What Google Play needs outside this site is in `docs/PLAY.md`.
