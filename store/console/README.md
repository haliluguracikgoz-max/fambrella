# The way through the Play Console

In the order in which the console takes it. The texts to paste stand in the files next to this one, the reasons in [`docs/PLAY.md`](../../docs/PLAY.md). Google changes names and places in the console now and then; whatever is asked and not answered here goes to PLAY.md first.

**Who does it**

| | |
|---|---|
| **we** | in the owner's browser, without asking again |
| **ask** | we too, but only after the owner has said yes in the chat to exactly this step: it binds them, makes something public, opens an access or cannot be undone |
| **owner** | nobody else: passwords, one-time codes, identity papers, bank account, tax form. We never type these, not even when asked to |

What the owner has to do is collected in Turkish in [`../YAYIN-LISTESI.md`](../YAYIN-LISTESI.md).

## 1. Before the first upload

- [ ] The bundle is a release build with `--dart-define=FB_HEALTH=false` and the public key of RevenueCat (`RC_KEY`), everything else as it is (`FB_BILLING=true`), signed with the upload key. Key and password lie outside of the repository, and the owner has a second copy.
- [ ] The merged manifest of this bundle has the permissions of PLAY.md 4 and no other. 16 KB pages and code size as in 6.20.
- [ ] The website runs with the same switches: `FB_HEALTH=false`, `FB_BILLING=true`, `FB_SEND_SMS=true`, `LICENCE_ALARMS=open`, and with `SUPPORT_EMAIL=support@fambrella.online`, `CONTROLLER_NAME`, `CONTROLLER_ADDRESS`. Privacy policy, terms and `/delete` open from another network, without a sign-in, in all seven languages.
- [ ] `support@fambrella.online` receives mail, and somebody reads it.
- [ ] The proofs on real phones in [`docs/NATIVE.md`](../../docs/NATIVE.md) ("Not proven yet", in three places) are done. Until then no answer and no film may say that a siren wakes a sleeping phone or that a text message arrives.
- [ ] **The map has every street** in each country where the app will be offered and where a tester lives. Today that is the European Union, Switzerland, Türkiye and all of Cyprus (`DETAIL_COUNTRIES` of the service `tiles`). Elsewhere it ends with the main roads, and a map without streets looks like a broken app.
- [ ] `REVIEW_ACCOUNTS` is set with both accounts, and every way in [reviewer.md](reviewer.md) has been walked from another network.
- [ ] The four films are online ([videos.md](videos.md)). Without them the first upload blocks the app entry.
- [ ] `node store/tool/listing.mjs check` and `node store/tool/console.mjs check --strict` find nothing.

## 2. The app entry and the internal test

| | Where | What | Who |
|---|---|---|---|
| 1 | *Home > Create app* | Name `Fambrella` and the rest as in `store/listing/en-US/title.txt`; package name `online.fambrella.app`, **final for ever**; default language *English (United States)*; *App*; *Free*, which can never be turned into *Paid* and need not be; contact address `support@fambrella.online`; three declarations: Google's rules for developers, the export laws of the USA, the terms of Play App Signing | ask |
| 2 | *Test and release > Testing > Internal testing* | *Create new release*, upload the bundle, testers: the owner's family. The forms of [permissions.md](permissions.md) appear in this step and have to be answered at once, films included. Normally a version is there within minutes; with sensitive permissions Google may review it first, for up to several weeks. Do this **before** the other forms of chapter 3 | we, the yes to 1 covers it |
| 3 | *Protected with Play > Play Store protection > Manage Play app signing* | Copy the three SHA-256 values and the one of the upload key into `ASSETLINKS_SHA256` of the website. Then open an invitation on a phone: it must open the app | we |
| 4 | *Test and release > Testing > Pre-launch report* | Sign-in of set 2, so that the robot does not become the main phone of the account the reviewers use. Languages Turkish and Arabic. Read the report after an hour | we |
| 5 | *Monetize with Play > Products* | Both products, RevenueCat, prices: [subscription.md](subscription.md). It needs the bundle of step 2, and Google can take 36 hours to know the key | we; **ask** before the key and the rights |

The internal version is also the one with which the owner's family tries everything for some days. What they find is repaired now, not in the closed test.

## 3. App content

*Monitor and improve > Policy and programs > App content*, tab *Needs attention*, button *Start declaration*. These answers are statements in the owner's name. The owner reads the summary in the checklist once and says yes to it; after that we fill in all of them.

| | Form | Answer |
|---|---|---|
| 1 | Privacy policy | `https://www.fambrella.online/privacy` |
| 2 | Ads | No |
| 3 | Sign-in details | [reviewer.md](reviewer.md), five sets |
| 4 | Target audience and content | 13–15, 16–17, 18 and over. Leave *Restrict Minor Access* alone, it is offered only for 18 and over. Does not appeal to children. Text below |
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
Fambrella is a private app for families, made for adults and for teenagers from 13. It is not made for children under 13, and our terms do not allow them an account. By our terms an adult creates the family. Others can join only with an invitation from an admin that works once and ends after 48 hours. There are no public profiles, no search for people and no chat with strangers.

Members can send each other text and voice messages. Every message and every person can be reported, and private messages from a person can be blocked. Whoever invites somebody aged 13 to 17 confirms to be the parent or guardian. Teenagers read who invites them and who will see what before they join. Location sharing works both ways, and a notification says how many people can see it.

There are no ads and no analytics or advertising services; only Google's payment component tells Google how it is working. The advertising ID is not used. Teenagers are offered one year, paid once, never a subscription.
```

## 4. The store page

| | Where | What | Who |
|---|---|---|---|
| 1 | *Grow users > Store presence > Store settings* | Category **Lifestyle**. Up to five tags: only the console shows their names; take those about family, location sharing and personal safety, none about health or children. E-mail `support@fambrella.online`, website `https://www.fambrella.online`, phone number empty | we |
| 2 | *Store listings*, all seven languages | `node store/tool/listing.mjs build` writes the texts to `store/out/` | we |
| 3 | the same page | Icon `brand/export/play/icon-512.png`, feature graphic `brand/export/store/feature-<language>.png`, the eight pictures with their alternative texts ([plan](../screenshots/plan.md)). No tablets, no video | we |
| 4 | *Monetize with Play > Products* | Names, benefits and descriptions of both products in all seven languages: `store/out/<language>/products.txt` | we |

## 5. The closed test

[closed-test.md](closed-test.md): set up, **ask** before *Send for review*, wait for the answer, 14 days with at least 12 people, then *Apply for production* (**ask**).

With our permissions the first review can take weeks. Send nothing else while it runs: later changes wait under *Changes not yet sent for review*. The answer comes by e-mail to the owner's address; we look into the console every day as well.

## 6. Publication

| | Where | What | Who |
|---|---|---|---|
| 1 | *Publishing overview* | *Turn on managed publishing*, if the console offers it. Google's page says it cannot be used when an app is published for the first time; then the app goes online by itself as soon as it is approved | we |
| 2 | *Production > Countries / regions* | the countries the owner has chosen in the checklist, and in them both products active, nothing more. South Korea never (PLAY.md 1.1) | we |
| 3 | *Production > Create new release* | *Add from library*: exactly the bundle that has been tested. Release notes: `store/out/whats-new.txt`, one block for all languages | we |
| 4 | *Publishing overview* | *Send for review*. The owner's yes has to include the publication, because the approval can publish the app | ask |
| 5 | the same page, after the approval | *Publish changes*, only if managed publishing was on; in the morning of a working day | we |
| 6 | Railway | Website: `PLAY_URL`. Server: the two settings of the closed test back ([closed-test.md](closed-test.md) 1) | we |
| 7 | a phone that has never seen the app | install it from Google Play; sign in, invitation, map, siren, SOS, purchase page with the real price | we |

## 7. The watch, afterwards

Only when the phone app is online and quiet. *Test and release > Advanced settings > Form factors > Add form factor > Wear OS*, a dedicated release track, the watch bundle with its own version code (from 10,000,001), closed test, then the opt-in to the review for watches. Listing with `node store/tool/listing.mjs build --with=watch`, square pictures; the website first needs a text and a switch for the watch. PLAY.md 6.21.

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
