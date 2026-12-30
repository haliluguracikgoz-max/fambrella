# The way through the Play Console

In the order in which the console takes it. The texts to paste stand in the files next to this one, the reasons in [`docs/PLAY.md`](../../docs/PLAY.md). Google changes names and places in the console now and then; whatever is asked and not answered here goes to PLAY.md first.

**Who does it**

| | |
|---|---|
| **we** | in the owner's browser, without asking again |
| **ask** | we too, but only after the owner has said yes in the chat to exactly this step: it binds them, makes something public or cannot be undone |
| **owner** | nobody else: passwords, one-time codes, identity papers, bank account, tax form. We never type these, not even when asked to |

What the owner has to do is collected in Turkish in [`../YAYIN-LISTESI.md`](../YAYIN-LISTESI.md).

## 1. Before the first upload

- [ ] The bundle is a release build with `--dart-define=FB_HEALTH=false`, everything else as it is, signed with the upload key. Key and password lie outside of the repository, and the owner has a second copy.
- [ ] The merged manifest of this bundle has the permissions of PLAY.md 4 and no other. 16 KB pages and code size as in 6.20.
- [ ] The website runs with the same switches: `FB_HEALTH=false`, `FB_PLUS=true`, `FB_SEND_SMS=true`, `FB_WATCH=false`, and with `SUPPORT_EMAIL=support@fambrella.online`, `CONTROLLER_NAME`, `CONTROLLER_ADDRESS`. Privacy policy, terms and `/delete` open from another network, without a sign-in, in all seven languages.
- [ ] `support@fambrella.online` receives mail, and somebody reads it.
- [ ] **The map has every street** in each country where the app will be offered and where a tester lives: `DETAIL_COUNTRIES` of the service `tiles`. Elsewhere it ends with the main roads, and a map without streets looks like a broken app.
- [ ] `REVIEW_ACCOUNTS` is set, and every way in [reviewer.md](reviewer.md) has been walked from another network.
- [ ] The four films are online ([videos.md](videos.md)). Without them the first upload blocks the app entry.
- [ ] `node store/tool/listing.mjs check` and `node store/tool/console.mjs check --strict` find nothing.

## 2. The app entry and the internal test

| | Where | What | Who |
|---|---|---|---|
| 1 | *Home > Create app* | Name `Fambrella` and the rest as in `store/listing/en-US/title.txt`; package name `online.fambrella.app`, **final for ever**; default language *English (United States)*; *App*; *Free*, which can never be turned into *Paid* and need not be; contact address `support@fambrella.online`; three declarations: Google's rules for developers, the export laws of the USA, the terms of Play App Signing | ask |
| 2 | *Test and release > Testing > Internal testing* | *Create new release*, upload the bundle, testers: the owner's family. The app is there within minutes, without a review. Do this **before** the forms of chapter 3: once they are complete, the first release waits for a review | ask |
| 3 | *Protected with Play > Play Store protection > Manage Play app signing* | Copy the three SHA-256 values and the one of the upload key into `ASSETLINKS_SHA256` of the website. Then open an invitation on a phone: it must open the app | we |
| 4 | *Test and release > Testing > Pre-launch report* | Sign-in of set 1, languages Turkish and Arabic. Read the report after an hour | we |

The internal version is also the one with which the owner's family tries everything for some days. What they find is repaired now, not in the closed test.

## 3. App content

*Monitor and improve > Policy and programs > App content*, tab *Needs attention*, button *Start declaration*. These answers are statements in the owner's name. The owner reads the summary in the checklist once and says yes to it; after that we fill in all of them.

| | Form | Answer |
|---|---|---|
| 1 | Privacy policy | `https://www.fambrella.online/privacy` |
| 2 | Ads | No |
| 3 | Sign-in details | [reviewer.md](reviewer.md), five sets |
| 4 | Target audience and content | 13–15, 16–17, 18 and over. *Restrict minors* off. Does not appeal to children. Text below |
| 5 | Content rating | [content-rating.md](content-rating.md) |
| 6 | Data safety | [data-safety.md](data-safety.md) |
| 7 | Health apps | *My app doesn't provide any health features* |
| 8 | Financial features | none |
| 9 | Government app, news, advertising ID | No, No, No |
| 10 | Trader status, terms of service | as declared for the account; `https://www.fambrella.online/en/terms` |
| 11 | Sensitive permissions, foreground services, full-screen intent | [permissions.md](permissions.md) |
| 12 | Child safety standards | only if it is there: [child-safety.md](child-safety.md) |

Text for the audience form, if it asks for details of the app:

```text max=1000
Fambrella is a private app for families, made for adults and for teenagers from 13. It is not made for children under 13, and our terms do not allow them an account. By our terms an adult creates the family. Others can join only with a personal invitation that works once and ends after 48 hours. There are no public profiles, no search for people and no chat with strangers.

Members can send each other text and voice messages. Every message and every person can be reported to us in the app, and a person can be blocked. Whoever invites somebody aged 13 to 17 confirms to be the parent or guardian. Teenagers read who invites them and who will see what before they join on their own phone. Location sharing is mutual, and a notification always shows it.

The app contains no ads, no advertising or analytics library and does not use the advertising ID.
```

## 4. The store page

| | Where | What | Who |
|---|---|---|---|
| 1 | *Grow users > Store presence > Store settings* | Category **Lifestyle**. Up to five tags: only the console shows their names; take those about family, location sharing and personal safety, none about health or children. E-mail `support@fambrella.online`, website `https://www.fambrella.online`, phone number empty | we |
| 2 | *Store listings*, all seven languages | `node store/tool/listing.mjs build` writes the texts to `store/out/` | we |
| 3 | the same page | Icon `brand/export/play/icon-512.png`, feature graphic `brand/export/store/feature-<language>.png`, the eight pictures with their alternative texts ([plan](../screenshots/plan.md)). No tablets, no video | we |
| 4 | *Monetize with Play > Products > Subscriptions* | [subscription.md](subscription.md). Prices as the owner has decided | ask |

## 5. The closed test

[closed-test.md](closed-test.md): set up, **ask** before *Send for review*, wait for the answer, 14 days with at least 12 people, then *Apply for production* (**ask**).

With our permissions the first review can take weeks. Change nothing while it runs: every change starts it again. The answer comes by e-mail to the owner's address; we look into the console every day as well.

## 6. Publication

| | Where | What | Who |
|---|---|---|---|
| 1 | *Publishing overview* | *Turn on managed publishing*, so that nothing goes online by itself in the night of the approval | we |
| 2 | *Production > Countries / regions* | the countries the owner has chosen, nothing more. South Korea never (PLAY.md 1.1) | ask |
| 3 | *Production > Create new release* | *Add from library*: exactly the bundle that has been tested. Release notes: `store/out/whats-new.txt`, one block for all languages | we |
| 4 | *Publishing overview* | *Send for review* | ask |
| 5 | the same page, after the approval | *Publish changes*, in the morning of a working day | ask |
| 6 | Railway, website | `PLAY_URL` | we |
| 7 | a phone that has never seen the app | install it from Google Play; sign in, invitation, map, siren, SOS, purchase page | we |

## 7. The watch, afterwards

Only when the phone app is online and quiet. *Test and release > Advanced settings > Form factors > Add form factor > Wear OS*, a dedicated release track, the watch bundle with its own version code (from 10,000,001), closed test, then the opt-in to the review for watches. Listing with `node store/tool/listing.mjs build --with=watch`, square pictures, `FB_WATCH=true` on the website. PLAY.md 6.21.

## 8. Every later version

- [ ] Before the upload: merged manifest and list of libraries compared with the version before. A new permission or library changes [data-safety.md](data-safety.md) or [permissions.md](permissions.md) first.
- [ ] `node store/tool/console.mjs check --strict`, and the ways in [reviewer.md](reviewer.md) walked again.
- [ ] No old bundle with other permissions left in a test track: Google reviews every track.
- [ ] In steps: 10 %, after two quiet days 50 %, then 100 %. An error in SOS, siren or location stops it at once.
- [ ] Every Monday: *Android vitals*, *Policy status*, reviews, open reports.

## If Google refuses

A refusal costs days and leaves the account unharmed. It becomes dangerous only when the same fault is sent in again and again.

1. Read the mail and *Policy status*: which rule, which version, which text or picture.
2. Look it up in PLAY.md 10: every risk has its way out there, some of them a switch in the build.
3. Repair all of it, also in the other tracks, and only then send it again.
4. Object only when Google is wrong, in a few plain sentences and with a film. **ask**
