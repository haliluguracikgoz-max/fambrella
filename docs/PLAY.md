# Google Play

What Google Play demands of Fambrella, what follows for the code, and what we declare. Read on **2026-12-30** on Google's own pages.

**How to read it.** `H 9799150` is a page of Play Console Help: `https://support.google.com/googleplay/android-developer/answer/9799150`. These pages show no date, so the day of reading counts. `D …` is a page of developer.android.com with its "Last updated" date. All of them are listed with links in [Sources](#11-sources). *Ours* marks a conclusion that no Google page states. *Community* marks something developers report in Google's forum, not Google itself. Rules are told in our own words: where a wording decides, open the link.

Long answers ready to paste, the store texts and the owner's checklist belong into `store/`. This page says why they are what they are.

1. [For the owner](#1-for-the-owner) · 2. [Account and health features](#2-account-and-health-features) · 3. [What the code must do](#3-what-the-code-must-do) · 4. [Permissions](#4-permissions) · 5. [Texts Google reads in the app](#5-texts-google-reads-in-the-app) · 6. [The rules, topic by topic](#6-the-rules-topic-by-topic) · 7. [App content, answers in short](#7-app-content-answers-in-short) · 8. [Dates](#8-dates) · 9. [Open and contradictory](#9-open-and-contradictory) · 10. [What could get us rejected](#10-what-could-get-us-rejected) · 11. [Sources](#11-sources)

**In short**

- The design fits Google Play as long as three things stay true: whoever is located knows it and can stop it, nothing in the app is hidden from its user or from Google's reviewer, and what we declare is what the build does.
- Health features do not fit a personal developer account. The build switch `FB_HEALTH=false` is the way around it (section 2).
- Four forms decide: background location, foreground services, SMS, sign-in for reviewers. Where Google may say no, another build is enough: `FB_SPECIAL_USE`, `FB_SEND_SMS`, `FB_HEALTH`. Background location has no way out, because it is the core of the app.
- The permanent connection instead of push is allowed, but Google's own guides advise against it. Expect questions, keep it cheap (6.3, 6.6).
- Two dates touch the code soon after the start: 2027-02-15 (memory and code size) and April 2027 (signed in on a new phone without typing, 6.24).

## 1. For the owner

### 1.1 To decide

**1. Shall medicines, health card and mood be in the first version?**

- Our recommendation: **no.** Google wants health apps to come from an organisation, not from a private person, and reminders for medicines count as health. A personal account can publish the other 20 of the 23 features. The three follow as soon as there is an organisation account.
- If yes: the organisation account comes first. It needs a registered business or association and takes 5 to 7 weeks (2.3).
- Also possible: the family installs a complete version directly on its phones, outside Google Play. That is extra work for us, because it is a second app with its own updates.
- We need the answer before the closed test.

**2. Shall Fambrella Plus be sold from the first day?**

- Our recommendation: **no.** Start with everything free and a history of 48 hours for everybody, and sell the 30 days later. Whoever sells is normally a trader under European law, and then Google shows the full address and a phone number to everybody on Google Play. Selling also needs a payments profile, tax details and more tests.
- If yes: we need an address and a phone number that may be public.
- If another app of the same account already earns money, that is so anyway, and this reason falls away.
- We need the answer before the first upload. What people once got for free has to stay free, so the 30 days must not be given away first.

**3. In which countries shall the app start?**

- Our recommendation: **the European Union and Switzerland first**, the others one by one.
- Türkiye: a law in force since 2026-11-01 makes social networks check the age of every new user through e-Devlet and keep out everybody under 15. It can be read as covering a family app with chat and location too. Let a lawyer answer this first.
- USA and Brazil: their laws want the app to ask the store for the user's age range. We have to build that first.
- United Kingdom: two written risk assessments come first. We can prepare them.
- South Korea: demands a licence for location services. Leave it out.
- Not examined yet: Arabic-speaking countries, Latin America, Canada.
- We need the answer before the app goes public. For Türkiye the lawyer should be asked now.

**4. Who reads reports and support mails?**

- Our recommendation: **the owner and a second person, every day.** A report about harm to a child must be handled within 24 hours, everything else within 72. We provide the steps; no technical knowledge is needed.
- Google can remove an app in which nobody acts on reports.

**5. Is it right that nobody under 13 uses the app?**

- Our recommendation: **yes**, as planned. For younger children Google asks for much more, and the start would be delayed.
- Tell us if a younger child of the family shall have the app.

**6. Is the technical name `online.fambrella.app` final?**

- Our recommendation: **yes.** After the first upload it can never be changed.

### 1.2 To do

Only the owner of the account can do these things.

| | What | By when | Cost and waiting time |
|---|---|---|---|
| 1 | Declare in the Play Console whether the account belongs to a trader. Google asks every account, whatever it publishes. Without the answer it can stop updates and remove apps ([H 17594752]) | **2027-02-01** | free |
| 2 | Look up the day the developer account was created. After 2023-11-13, twelve people must test the app for 14 days before it can go public (2.4) | now | free |
| 3 | Ask 15 to 20 adults with an Android phone whether they will test and stay for 14 days. Twelve are needed, and some always drop out | before the closed test | free, 14 days and then up to 7 days for Google's answer |
| 4 | Ask a lawyer: does the Turkish law of question 3 cover us, and what does privacy law ask of us (in Türkiye, and in the EU if the provider lives outside it)? The questions are ready | Türkiye: before it opens. EU: before the app goes public | lawyer's fee |
| 5 | Sign in to the Play Console and go through the forms with us. All answers are ready | when the app is ready | free, no new fee for another app |
| 6 | Have two Android phones ready for four short videos that Google wants to see. The script is ready | before the forms | free |
| 7 | Read Google's mails to the account every day while a review is running | from the first upload | a review takes hours to 7 days, with our permissions up to several weeks |
| 8 | Keep the signing key and its password in two safe places | at the first upload | free |

## 2. Account and health features

### 2.1 The rule

- Whoever offers certain services must publish as an organisation. For health the text says: "Health apps, such as Medical apps and Human Subjects Research apps" ([H 10788890], point 1.2; the same demand in [H 13634885]).
- A health app is one designed to support health, well-being, including mental well-being, or medical care. Named as medical apps are, among others, apps for patients, for managing a disease and for remote monitoring. A family safety app is not mentioned ([H 13996367]).
- An app that is mainly something else but has health features falls under the *health policy*: declaration, privacy policy, disclaimer ([H 12261419]). That page does not say that it also needs an organisation account.
- From the closed test on, every app must tick its health features in a form. *Medication and Treatment Management*, with medication reminders as an example, stands there under the heading **Medical** ([H 14738291]).

So the sentence leaves room and the form does not. No page says that an app with another main purpose is exempt, and none says that one ticked box is enough for the demand. *Community:* a developer who was refused was told that the category or a declared feature was the reason. *Ours:* with medicines ticked, count on the demand.

The rule was announced on 2024-07-17 for new accounts first, with news for existing ones to follow ([H 14993590]). I found no page with a date for older accounts. The text speaks of creating an account; the summary on the same page has no such limit. Do not count on being exempt.

### 2.2 What has to go, what may stay

| Feature | Box in the health form | On a personal account | What may stay, and in which words |
|---|---|---|---|
| Medicines and stock (2) | *Medication and Treatment Management* (Medical), named literally | **out** | A calendar entry that repeats every day and reminds, with a title the person writes. The app itself says nothing about medicines: no dose, no stock, no pill icon, no example, no "taken" and "missed". The medicine feature under another name would be a false declaration |
| Health card (16) | *Healthcare Services and Management* (Medical): managing health records | **out** | An **emergency card**: name, photo, emergency contacts with a call button, also on the locked phone. No field for notes, because people would write health data into it and we would be asking for it |
| Mood (20) | None fits exactly. Nearest: *Mental and Behavioral Health* (Medical) or *Stress Management …* (Health and fitness) | **out** in the first version | The only judgement call of the three. A greeting for the day without history, weekly strip, average or alert would not be a health feature (*ours*). The gain is not worth the argument |
| Inactivity, "Nasılsın?" (6, 7) | *Healthcare Services …* also names care of the elderly | stays | A check-in for **every** member. Never "elderly care", "patient", "fall" |
| Roles *elder* and *caregiver* (21) | the same | stay | Without medicines the caregiver is a helper: call the role "Yardımcı" / "Helper" in this build. *Elder* is about large buttons and a check-in, not about care |
| Calendar (18) | the same names medical appointments | stays | Kinds are appointment, birthday, other. No doctor in examples, icons, screenshots |
| SOS, silent SOS, crash, SMS (5, 14, 15, 17) | *Emergency and First Aid* (Medical) means information for emergencies and first-aid instructions | stay, box not ticked | "Alerts your family". Never "medical alert", "first aid", "rescue" |
| Movement (6, 9, 14) | *Activity and Fitness* | stays, box not ticked | Told from speed and a motion sensor. **No step counter and no `ACTIVITY_RECOGNITION`**: the form also wants a box from an app that uses health data for something else, and activity data is Google's example ([H 14738291], [H 12261419]) |

The form then says *My app doesn't provide any health features*, and that must be true for every screen, text and picture.

### 2.3 The ways

| | 1. Personal account, no health features | 2. Personal account, all features, declared truthfully | 3. Organisation account |
|---|---|---|---|
| Fits the text of the rule | yes | no | yes |
| Features | 20 of 23 | 23 | 23 |
| Needs | `FB_HEALTH=false` | nothing | a registered business, association or similar; its D-U-N-S number (free of charge); a website proven in Search Console ([H 13205715]); the organisation's document and the owner's ID; an e-mail address and a phone number that will be public ([H 13628312], [H 10841920]) |
| Time | none | none to try; the answer comes at the closed test, because the health form is due from there on | up to 30 days for the number ([H 13628312]), some days for the documents, at least 72 hours of waiting after the change ([H 16260648]): plan 5 to 7 weeks |
| Main danger | a leftover of a health feature in a text, a picture, the website or the bundle | refusal at the first review or at any later update | cannot be turned back into a personal account; name, full address and phone number of the organisation become public for every app of the account |

**What a refusal costs** ([H 9899234]). A refused app or update is not published, the version before stays online, and the page says that the standing of the account does not suffer. Refusals and removals that repeat themselves can lead to a suspension; that counts as a strike, and several strikes can end the account and accounts related to it, with every app in them. The page also warns not to send a refused app again before the fault is repaired. A **wrong** health declaration is a different thing: it is false information to Google ([H 10788890], point 3.1) and misleads the review ([H 9888077]).

*Ours:* one honest try costs days. Trying again and again, or declaring "no health features" while there are some, puts every other app of the account at risk.

**Way 3 has two forms.** Turning the existing account into an organisation account takes all its apps along and changes their public name, address and phone number for good ([H 16260648]). Or a second account only for Fambrella: US$25, the other apps stay as they are, and an app can be moved between accounts later ([H 6230247]). One D-U-N-S number may serve several accounts ([H 13634888]). I found no page that forbids one person to own a personal and an organisation account.

### 2.4 Closed test with 12 testers

- It applies to personal accounts **created after 2023-11-13** ([H 14151465]). At least 12 testers must have been opted in without a break for the 14 days before production access is requested. The internal test does not count.
- What decides is the day the account was created. The page describes the duty for each app and names no exception for accounts that already have apps in production. *Ours:* a new app has to pass it again.
- How to see it: the receipt for the registration fee shows the date (Google advises to search the owner's mailbox for "developer registration fee", [H 6230247]). And once the app entry exists: if *Test and release > Production* is switched off and the Dashboard offers *Apply for production*, the duty applies; if a production release can be created, it does not.
- Organisation accounts are not named on that page. *Community:* after converting an account a developer was still asked for the test. So do not convert in order to avoid it.

### 2.5 Recommendation

With a personal account, publish the first version with `FB_HEALTH=false`: it keeps 20 of the 23 features and costs nothing but the switch. Bring medicines, health card and mood later through an organisation account, and never try them out on an account that also holds other live apps.

### 2.6 What `FB_HEALTH=false` has to reach

Google reads more than the app. All of this belongs to the switch:

- app and watch: screens, texts, tiles, widgets, notification channels, examples; the role *caregiver* is called "Yardımcı" / "Helper" (2.2). The code is absent, not switched off by the server ([H 9888077]: no dormant features, nothing that can be activated from afar)
- store text and screenshots (`node store/tool/listing.mjs build --without=health`)
- **privacy policy, terms and the website** that the listing links to; reviewers open it. A site that offers medicine reminders for an app that declares no health features invites the question. The site needs the same switch
- Data safety form without *Health info*, consent screen for health data absent
- the server may keep the endpoints, but this build never calls them

Changing back to `true` is an update with a new health declaration, a new Data safety form, a new privacy policy and the disclaimer of 6.15, on an account that may have them.

## 3. What the code must do

**Settled in the contract** (`FEATURES.md`, `NATIVE.md`, `api/`): three build switches; no lock on anybody's sharing; ages 13 and up; no step counter and no activity permission; one service that starts as `specialUse` and adds `location` only when Android allows it; "Korumayı durdur" behind the phone's own lock; wake lock released after the pong; `SCHEDULE_EXACT_ALARM` only; full-screen fallback; alarm channel created again after Do Not Disturb access; report and block; consent for health data; deletion with and without the app; review accounts; permissions that never appear.

**Still open:**

| | What | Why | Who |
|---|---|---|---|
| a | The location disclosure stands before Android's **first** location question too, in two steps (5.1) | [H 9799150]: a disclosure that comes after the first question counts as missing | f-family |
| b | Reading a QR code: remove `mobile_scanner`. Our code is an https link, so the phone's own camera opens it, and the six characters can be typed | Inside is Google's ML Kit. It sends an installation id, phone model and usage data to Google for analytics ([ML Kit]); we would have to declare analytics, which we say we do not have. It also brings `CAMERA`, a bar-code model and CameraX 1.6.1 with an open 16 KB fault (6.20). It is still in `app/pubspec.yaml`, used nowhere | app |
| c | When the person ends the app in Android's list of active apps, do not start again silently: fetch over HTTP and show "Koruma durduruldu. Tekrar açılsın mı?" | Android ends the whole app without a word, alarms still fire ([D handle-user-stopping]). `ApplicationExitInfo` with `REASON_USER_REQUESTED` tells it. The policy wants a service that the person can stop | native |
| d | Since Android 14 the ongoing notification can be swiped away while the phone is unlocked. Post it again when its state changes, not at once | [D 14 all apps]; a person located must be able to see it | native |
| e | `bundle { language { enableSplit = false } }` and Android Gradle plugin 8.11.2 or newer (now 8.11.1) | Without the first, a phone gets only its own language from Play and the choice in the app fails for native texts ([D bundle]). Below 8.11.2 Play guesses the values of code shrinking ([D code-optimization]) | app |
| f | Reasons for a report: also *sexual content* and *harm to a child*; the last one comes first with us | [H 9876937], [H 9878809] | f-chat, server |
| g | The start page of the silent SOS says that the next page looks like a shopping list and what the ticks mean (5.6) | A disguised page is a hidden feature unless it is explained to the person and to the reviewer ([H 9888077]). It is in the reviewer notes | f-sos |
| h | At set-up the person reads that the family can sound a siren at full volume, and chooses who may (5.3) | Changing a device setting needs knowledge, consent and a way back ([H 9888077]) | f-sos, f-family |
| i | A second review account without the plan, and words that make the simulated member act (6.19) | The reviewer must see the purchase screen and hear a siren | server |
| j | Signing in without typing on a new phone (Restore Credentials) | Demanded from April 2027 ([H 17492799]) | app, server |
| k | `res/raw/keep.xml` for the watch capabilities in phone **and** watch; no full-screen permission and no `connectedDevice` service on the watch; ask for notifications there | Release builds would not find each other; the watch supports no full-screen alerts (6.21) | wear, fb_wear |
| l | A build without the plan (`FB_PLUS=false`): no purchase screen, no "Fambrella Plus" in 5.1, help and settings | If the owner starts without selling (1.1). A hint at something that cannot be bought misleads, and a screen switched on later from the server would be a hidden feature ([H 9888077]) | app, f-family |
| m | The adult who adds a member of 13 to 17 confirms to be the parent or guardian | Consent for a minor's data; helps in review (6.16) | f-family |
| n | What must come to the minute (dose, end of the safety timer, question) uses `setAlarmClock()`, not the call of the watchdog. It shows Android's alarm sign in the status bar, so use it for nothing else | `setExactAndAllowWhileIdle()` fires at most once in 9 minutes **per app** in deep sleep, so a watchdog alarm can delay a reminder; `setAlarmClock()` ends the deep sleep ([D doze]) | native |
| o | The main sentence of 5.1 stands word for word on the **website** too | [H 9799150] wants the disclosure in the app, in the store text and on the website | site |
| p | One sentence about the silent SOS in terms, privacy policy and help (6.7) | The rule must be public, the single case never | site, f-sos |

## 4. Permissions

| Permission | For | When we ask | Form in the console | Without it |
|---|---|---|---|---|
| `POST_NOTIFICATIONS` | all alerts, the ongoing notification | first run | none | "Koruma durumu" red |
| `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` | map, SOS, timer, trips | 5.1, step 1 | precise location, needed by 2027-01-27 | the app works, no position |
| `ACCESS_BACKGROUND_LOCATION` | sharing with the app closed, arrivals and departures, service with `location` started from the background | 5.1, step 2 | **location permissions**, with video | position only while the app is open or was just left |
| `FOREGROUND_SERVICE`, `…_SPECIAL_USE`, `…_LOCATION` | the one service | not asked | **foreground services**, one entry and one video for each type | 6.3 |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `INTERNET`, `VIBRATE` | the link | not asked | none | |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | the link in deep sleep | first run (5.4) | none | alerts can be minutes late |
| `SCHEDULE_EXACT_ALARM` | watchdog, reminders, timers | first run | none | battery exemption allows most of it |
| `USE_FULL_SCREEN_INTENT` | SOS, siren, crash, timer over the lock screen | first run | **full-screen intent**: not an alarm or calling app | heads-up with the same buttons |
| `ACCESS_NOTIFICATION_POLICY` | sound through Do Not Disturb | with the siren test | none | alarm volume only |
| `SEND_SMS` | SOS and crash without internet | with emergency contacts (5.2) | **SMS and call log**, with video | `FB_SEND_SMS=false`: the finished message opens |
| `CALL_PHONE` | calling a relative from the SOS and emergency card on the locked phone | with emergency contacts, optional | none | the dialler opens |
| `RECORD_AUDIO` | voice messages | first press on the microphone | none | text only |
| `com.android.vending.BILLING` | the plan, comes with the library | not asked | subscription set-up | |

**Never**, and why: `READ_SMS`, `RECEIVE_SMS`, `READ_CONTACTS` (the contact picker is enough), `READ_MEDIA_*` (the photo picker is enough), `CAMERA` (3 b), `QUERY_ALL_PACKAGES` (restricted; name single packages in `<queries>`), `AD_ID`, `USE_EXACT_ALARM` (only for alarm and calendar apps), `ACTIVITY_RECOGNITION` (health data, 6.13), `BODY_SENSORS`, `HIGH_SAMPLING_RATE_SENSORS`, `SYSTEM_ALERT_WINDOW`, accessibility service, device admin, and the `isMonitoringTool` entry.

Libraries add permissions. Read the merged manifest of the **release** build before every upload; the test of the contract does that. Every permission, also in a forgotten test track, is reviewed ([H 9799150], [H 9214102]).

## 5. Texts Google reads in the app

A disclosure comes directly before Android's question, in the normal course of the app, not in a menu, and speaks of nothing else. The person agrees by tapping. Back, a tap beside it or waiting never counts as a yes ([H 10144311], [H 9888076]). After a no the app goes on, and "Koruma durumu" shows what is missing. The other languages are written from these two.

### 5.1 Location

One screen, two steps. **The main sentence stays visible in both.** Step 1, Android's question (while using the app), step 2, Android's page for background location. If the first answer is no, there is no step 2.

| | tr | en |
|---|---|---|
| Title | Konumun, uygulama kapalıyken de | Your location, even when the app is closed |
| **Main sentence** | Fambrella, uygulama kapalıyken veya kullanılmıyorken de konum verilerini toplar. Bunu şu özellikler için yapar: canlı konum, varış ve ayrılış bildirimleri, yolculuk, güvenlik sayacı, SOS, kaza algılama ve konum geçmişi. | Fambrella collects location data to enable live location, arrival and departure alerts, trips, the safety timer, SOS, crash detection and location history, even when the app is closed or not in use. |
| Kim görür? / Who sees it? | Yalnızca konumunu paylaştığın aile üyeleri. Her biri için tam, yaklaşık veya kapalı seçersin. | Only the family members you share with. For each of them you choose exact, approximate or off. |
| Acil durumda? / In an emergency? | SOS sırasında tüm ailen yerini görür, acil durum kişilerine SMS ile gidebilir. Yolculukta seçtiğin kişiler, güvenlik sayacın dolarsa haber verdiğimiz kişiler görür. | During an SOS your whole family sees where you are, and your emergency contacts may get it by text message. On a trip the people you choose see it, and when your safety timer runs out, the people we alert. |
| Ne kadar saklanır? / How long is it kept? | Şifreli olarak sunucumuza gider ve 48 saat sonra silinir, Fambrella Plus ile 30 gün sonra. Yalnızca son konumun, yenisi gelene kadar en fazla 30 gün durur. Satmayız, reklam için kullanmayız. | It travels encrypted to our server and is deleted after 48 hours, with Fambrella Plus after 30 days. Only your latest position stays until there is a newer one, for 30 days at most. We don't sell it or use it for ads. |
| Last line, quiet | İstediğin zaman Koruma durumu sayfasından durdurabilirsin. | You can stop this at any time under Protection status. |
| Buttons | Devam et · Şimdi değil | Continue · Not now |
| **Step 2**, instead of the lines | Son adım: Açılan sayfada "{optionLabel}" seçeneğini işaretle. Böylece telefon cebindeyken de çalışır. | One last step: on the next page choose "{optionLabel}", so it also works while the phone is in your pocket. |
| Buttons | Ayarı aç · Şimdi değil | Open settings · Not now |

`{optionLabel}` comes from `PackageManager.getBackgroundPermissionOptionLabel()` (Android 11 and later, in the phone's language, so isolate its direction). From Android 11 the choice is on a settings page, on Android 10 in the dialog itself ([D background permission]). Android 8 and 9 have no step 2.

The English sentence follows the form that Google recommends and names **every** feature that uses the position in the background. It stands word for word in the store text, on the website and in the privacy policy as well ([H 9799150]). If a feature leaves the product, it leaves all four together. In a build without the plan the words about Fambrella Plus are left out.

### 5.2 SMS (only with `FB_SEND_SMS`)

- tr: SOS veya kaza sırasında internet yoksa ya da birinin telefonu çalmıyorsa Fambrella adını, saati ve yerini SMS ile acil durum kişilerine ve ailene gönderir. Başka hiçbir şey için SMS göndermez, mesajlarını okumaz. Operatörün ücret alabilir.
- en: If there is no internet during an SOS or a crash, or somebody's phone does not ring, Fambrella sends your name, the time and your location by text message to your emergency contacts and your family. It sends texts for nothing else and never reads your messages. Your carrier may charge for them.

### 5.3 Sound at full volume

- tr: SOS, siren ve yardım çağrıları, telefonun sessizde veya Rahatsız Etmeyin açıkken de tam sesle çalar. Ses ayarın hemen sonra eski haline döner. Senin telefonunda kimin siren çalabileceğini sen seçersin.
- en: SOS, sirens and calls for help ring at full volume, even when your phone is silent or on Do Not Disturb. Your volume goes back to what it was right after. You choose who may sound a siren on your phone.

### 5.4 Always connected

- tr: SOS ve siren saniyeler içinde gelsin diye Fambrella sunucumuza bağlı kalır. Bunun için pil kısıtlaması olmadan çalışması gerekir. Bağlıyken bir bildirim görürsün. Koruma durumu sayfasından durdurabilirsin.
- en: Fambrella stays connected to our server, so that an SOS or a siren arrives within seconds. For that it has to run without battery restrictions. You see a notification while it is connected, and you can stop it under Protection status.

### 5.5 Health data (only with `FB_HEALTH`)

- tr: İlaçlarını, kan grubunu, alerjilerini, hastalıklarını, notlarını ve ruh halini yalnızca sen istersen saklarız: sana hatırlatmak, kartını kilit ekranında göstermek ve kaçan bir dozu yakınlarına bildirmek için. Kabul ediyor musun? Vazgeçersen hepsini sileriz. Fambrella tıbbi bir cihaz değildir; sağlığınla ilgili kararlar için doktoruna danış.
- en: We store your medicines, blood type, allergies, conditions, notes and mood only if you want us to: to remind you, to show your card on the lock screen and to tell your close contacts about a missed dose. Do you agree? If you change your mind, we delete all of it. Fambrella is not a medical device; ask your doctor about decisions on your health.
- Buttons: Kabul ediyorum · Şimdi değil / I agree · Not now. Nothing is ticked beforehand.

### 5.6 Silent SOS, on its start page

- tr: Sessiz SOS sürerken telefonun ses çıkarmaz. Uygulamadan başlatırsan ekranda sıradan bir alışveriş listesi görünür. İlk üç işaret sana şunu söyler: gönderildi, görüldü, biri geliyor. Karodan, kısayoldan veya saatten başlatırsan ekranda hiçbir şey açılmaz.
- en: While a silent SOS runs, your phone makes no sound. If you start it in the app, the screen shows what looks like an ordinary shopping list. The first three ticks tell you: sent, seen, someone is coming. If you start it from the tile, the shortcut or the watch, nothing opens on the screen.

## 6. The rules, topic by topic

### 6.1 Background location

**Rule.** Only for a core function, with a clear benefit, declared for **one** feature, disclosed in the app, in the store text, on the website and in the privacy policy ([H 9799150]; policy [H 9888170]). From 2027-01-27 a stricter text applies: the least possible scope, and no fine location where coarse is enough ([H 16909972]). A family app that shares the position all the time is Google's own example of a legitimate use ([D location permissions]).

**Fits.** Yes. It is the main function, visible, mutual, and each person can switch it off.

**Code.** Screen 5.1. `ACCESS_BACKGROUND_LOCATION` is asked alone, never together with the first question. No position leaves the phone before the yes. Whoever says no can use the rest.

**Console.** *App content > Sensitive app permissions > Location permissions.* One feature only: naming several is a stated reason for refusal.

> *Feature:* Live location sharing within a family. Members who agreed to share see each other's current position on a map, also while the phone of the person sharing is in a pocket and the app is closed. Sharing is mutual: both people must share with each other. Each person chooses exact, approximate or off for every other member at any time, and can stop everything with one button. While the location is shared, an ongoing notification says so and names how many people can see it.
>
> *Why in the background:* The person who is looked for is usually not using the app. To know whether somebody has come home, or where somebody is during an SOS, the family needs the position while that phone is locked.

**Video**, at most 30 seconds, YouTube link or mp4 on Google Drive, English interface: the disclosure so that it can be read, Continue, Android's question, step 2, "Allow all the time", then the app is closed, the notification is shown, and a second phone sees the position move.

**Rejected if** the disclosure comes too late, sits in a menu or lacks a feature; the video shows only the map; a test track still holds an old build; store text or website lack the main sentence of 5.1. **Fallback:** repair and send again. There is no version of this app without background location; without it only trips and SOS, started by hand, would remain.

### 6.2 Precise location

**Rule.** From 2027-01-27 an app with `ACCESS_FINE_LOCATION` must declare why neither coarse location nor Android's location button is enough. The form exists since December 2026; an extension of 60 days can be taken once ([H 17033915], [H 16909972]).

**Fits.** Yes: live sharing, area specific actions, one-time sharing in an SOS. **Code:** the app works with approximate location and says what then does not (arrivals, crash place). **Console:**

> Precise location is needed to find a person in an emergency, to tell which side of a road or which building they are at, and to notice arrival at a place with a radius of 100 to 1000 metres. Approximate location covers about 3 square kilometres and cannot do that. The location button gives a position once, while a family needs it continuously and while the app is closed. Users can grant approximate location instead, and can show every member an approximate circle only.

### 6.3 The permanent service

**Rule.** A foreground service needs a type, its permission and, for each type, a declaration with a description, what happens when the work is deferred or interrupted, and a video. The use must be a benefit and part of the core, started by the person or noticeable, stoppable, not deferrable, and end when it is done ([H 16559646], [H 13392821]). `specialUse` is for valid uses that no other type covers; a property in the manifest says what for ([D service-types]).

**Is another type better?** No:

| Type | Why not |
|---|---|
| `remoteMessaging` | hands over text messages between devices of one person |
| `connectedDevice` | an external device; the video must show pairing it inside the app |
| `dataSync` | six hours a day at most ([D timeout]), for a transfer the person starts |
| `location` alone | fits only while the position is shared. An SOS must also reach somebody who shares with nobody. This is our fallback |

**Fits.** With doubt. All five criteria can be answered, but Google's quality list names a connection held only for notifications as a poor use of a background service ([D core quality]), and the page on Doze recommends Google's own push service instead ([D doze]). The honest reasons for ours: the sender sees within seconds whether the phone really rings, a phone that has become unreachable is noticed, and data about an emergency goes through no third party.

**Code.** One service, as in the contract. Property:

```xml
<service android:name=".FamilyService" android:exported="false" android:foregroundServiceType="specialUse|location">
  <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
    android:value="Keeps one connection open so that SOS alarms, sirens and safety check-ins of the user's family arrive within seconds. Starts when the user turns family protection on, is always visible as a notification, ends when the user turns it off or signs out." />
</service>
```

With `FB_SPECIAL_USE=false` permission, type and property are absent from the manifest.

**Console**, *App content > Foreground service permissions*:

> *specialUse.* Keeps one connection to the server of the user's family open, so that SOS alarms, sirens and safety check-ins arrive within seconds, and the sender sees at once whether the phone rings or cannot be reached. The user turns it on when joining a family, sees it as an ongoing notification and can stop it at any time under Protection status. No other type fits: the work is not a transfer, does not use an external device, and must also run while the user shares no location.
> *If deferred:* an SOS or a siren arrives minutes late, when help may be needed at once. *If interrupted:* the phone does not ring in an emergency, and the family sees it as unreachable.
>
> *location*, use case *User-initiated location sharing.* The user turns on location sharing with chosen family members. The service then sends the position while the app is closed. The notification says that location is shared and with how many people.
> *If deferred:* the family sees an old position; during an SOS helpers go to the wrong place. *If interrupted:* the position gets old, the app shows its age.

**Videos.** *specialUse:* protection is turned on, the notification appears, the phone is locked, a second phone sounds a siren, the first rings, "Korumayı durdur" ends the service (it asks for the phone's own lock, so that nobody else can silence the phone). *location:* the person switches sharing on, closes the app, the second phone sees the movement, sharing is switched off.

**Rejected if** the text sounds like "keeps the app alive", the video shows no trigger, or the service runs before anybody turned it on. **Fallback:** build with `FB_SPECIAL_USE=false`, remove the declaration, and tell people in "Koruma durumu" that alerts can take up to 15 minutes while nothing is shared.

### 6.4 Starting without the person

**Rule.** Since Android 12 an app in the background may start a foreground service only in listed cases: among them after boot or an update, after a change of clock or time zone, on a geofence or activity transition, after an exact alarm for something the person asked for, and when the person has exempted the app from battery optimization. A service with type `location` additionally needs `ACCESS_BACKGROUND_LOCATION`, or Android throws ([D bg-start]). Android 15 forbids to start some types after boot: `dataSync`, `camera`, `mediaPlayback`, `phoneCall`, `mediaProjection`; since Android 14 `microphone`. **Ours are not among them** ([D 15 behaviour]). Android 16 gives jobs that run beside a foreground service a quota ([D 16 all apps]).

**Fits.** Yes, as the contract describes it. **Test:**

```sh
adb shell am compat enable FGS_BOOT_COMPLETED_RESTRICTIONS online.fambrella.app
adb shell am broadcast -a android.intent.action.BOOT_COMPLETED online.fambrella.app
adb shell cmd activity stop-app online.fambrella.app     # what "Stop" in the list of active apps does
```

After "Stop" nothing calls us back, yet alarms and jobs still fire (3 c).

### 6.5 Exemption from battery optimization

**Rule.** Google Play does not allow apps to go around power management unless they belong to the kinds named on Android's page ([H 16559646], section *Device and Network Abuse*). The table there accepts safety apps that keep people and their families safe, with or without Google's push service, and does not accept an ordinary chat app ([D doze]).

**Fits.** Yes, and unusually clearly, as long as we are a safety app and not a chat with a map. **Console:** no form. The text for a question from the review:

> Fambrella is a safety app for families. It must receive SOS alarms and sirens from family members within seconds, also in Doze, and send the position of a person in danger. The Android documentation lists family safety apps among the acceptable uses of this exemption. The app asks once, explains why, and works on with delays if the user declines.

**Code.** Ask with `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` after 5.4, once. **Fallback:** open the list `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS` instead, which needs no permission.

### 6.6 Vitals, and what a ping costs

**Rule.** Over a threshold an app loses visibility, and its listing can show a warning ([H 9844486], [D vitals]).

| Value | Threshold | For us |
|---|---|---|
| Partial wake locks | 2 hours within 24 hours, in more than 5 % of sessions over 28 days ([D wakelock], enforced since 2026-03-01) | **The one that can hurt.** A ping every 240 s is 360 a day. Holding the lock 30 s each time makes 3 hours; 2 s make 12 minutes |
| Wake-ups by alarms | sessions with more than 10 an hour are shown ([H 9844486], [D wakeup]) | alarm every 15 minutes: 4 an hour. A ping is no alarm |
| Crashes, app not responding | 1.09 % and 0.47 % of daily users; on one phone model 8 %, on one watch model 4 % and 5 % ([H 17492799]) | |
| Core value: daily among monthly users, uninstalls | below 8 %, above 5 %: a warning on the listing and fewer places in the store ([H 9844486]) | people open a safety app rarely. Watch it; widget and watch do not count as opening |

**Interval.** Shorter pings cost battery, longer ones die unnoticed at the carrier. 4 minutes is a sensible start; go up towards 10 where the network keeps the connection. Test: `adb shell dumpsys batterystats --reset`, one night, then the wake-lock time of the app.

**Vitals exist only with enough users.** In the first months nobody warns us, so the diary of `fb_core` counts.

### 6.7 Monitoring and stalkerware

**Rule.** Apps that watch another person are allowed only if they are made and advertised exclusively for parents and their children, or for employers. Such an app may not follow anybody else, not even with consent and a notification. It carries the flag `isMonitoringTool` and must show itself at all times ([H 9888380], [H 12955211]).

**Fits.** *Ours:* Fambrella is not such an app and must never look like one. Everybody shares by their own choice, both ways, and can end it. **We do not set the flag:** it would say that the app is only for watching children, and then no adult could use it.

**The person located always** knows who sees them and who hears about their arrivals, sees the ongoing notification with the number of viewers, is told before joining what will be shared, can switch off each person and everything, and is told who changed something for them. Nobody can lock, hide or switch on anything on another person's phone. "Korumayı durdur" asks for the phone's own lock and says beforehand who will be told: that keeps strangers from silencing the phone and leaves the person free.

**Words.** Never "track", "monitor", "spy", "follow secretly", "control", "takip et", "izle", "gizlice". Say "share", "see each other", "by mutual consent".

**Silent SOS** hides something twice, for the protection of whoever starts it. On their own phone: text 5.6 explains it. And from members who were left out: for them the phone looks as if it had lost its connection, which is not so. Google forbids apps to mislead people about what they do ([H 9888077]). So the rule is public and the single case never is. Terms, privacy policy and help say to everybody: "Bir üye, acil durumda ailede kimin haber alacağını kendisi seçebilir." / "In an emergency a member can choose who in the family is told." The reviewer notes describe the whole behaviour.

**Rejected if** one screenshot shows a parent checking on a child without the child's side, or a review sees the role *child* as a target of monitoring. **Answer to Google:** the mutual design, with the screen where a child switches sharing off. **Fallback:** rename the role to "13–17 yaş" alone, without "child".

### 6.8 SMS

**Rule.** `SEND_SMS` only for the default SMS app or a listed exception. One is *Physical safety/emergency alerts to send SMS*. It is temporary, granted only if there is no other way, and only for a core function that the description promotes. *Family or device locator* stands on the list of invalid uses ([H 10208820]).

**Fits.** The exception fits word for word; the danger is that a reviewer sees a family locator. So SMS is only for SOS and crash, and the description says so in its section on emergencies.

**Console.** The form appears with the first bundle that contains the permission, **in test tracks too, and blocks every other change of the listing until it is answered** ([H 9214102]). A review can take several weeks. Tick *Physical safety/emergency alerts to send SMS*.

> When a user starts an SOS, or the app detects a car crash, and the phone has no internet connection, the app sends one text message with the user's name, the time and a map link to the emergency contacts the user has chosen and to the members of the family. It also sends it to a family member whose phone does not confirm the alarm within 20 seconds. There is no alternative: without internet only SMS reaches the family, and a person in danger may not be able to press "send" in another app. SMS is never used to locate, invite, remind or verify anybody. The app does not read or receive SMS.

**Video:** flight mode with mobile signal, SOS held for two seconds, "SMS gönderildi", the second phone with the message.

**Rejected if** the reviewer sees the locator first, or the description hides the SMS. **Fallback:** `FB_SEND_SMS=false`. `ACTION_SENDTO` with `smsto:` opens the finished message to all recipients, one tap sends it. The store text has a second version of that sentence. **Upload the first bundle to a test track without the permission** if there is no time to wait for this answer; the switch makes that easy.

### 6.9 Calls

**Rule.** `CALL_PHONE` is a normal runtime question; no policy names it and no form asks for it (*searched in the whole policy text, [H 18977446]*). `ACTION_CALL` cannot call emergency numbers, `ACTION_DIAL` can. **Fits**, optional, asked where emergency contacts are set up. Emergency numbers always open the dialler. **Fallback:** `ACTION_DIAL` everywhere, no permission.

### 6.10 Full-screen alerts

**Rule.** Granted by itself only to apps whose core is alarms or calls. Everybody else declares that it is not, asks the person, and must work without it ([H 13392821], [H 9888170]).

**Fits.** *Ours:* declare **not** an alarm or calling app. It would be tempting and wrong. **Code:** `canUseFullScreenIntent()`, `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT`, all buttons also in the heads-up notification. Never for chat, offers or reminders. **Console:** *App content > Full-screen intent permission > No.*

### 6.11 Exact alarms

**Rule.** `USE_EXACT_ALARM` is for alarm clocks, timers and calendars as the core of an app ([H 16558241]). `SCHEDULE_EXACT_ALARM` is refused by default since Android 14, is granted on a settings page and taken away again when the app moves to a new phone ([D exact alarms]).

**Fits.** With `SCHEDULE_EXACT_ALARM`. **Code:** `canScheduleExactAlarms()` before each use, plan everything again on `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED`. Apps exempt from battery optimization may set exact alarms without it, but ask anyway: with target 37 it keeps the siren audible (6.12). In deep sleep such an alarm fires at most once in 9 minutes for the whole app, so 15 is safe for the watchdog, but see 3 n. **Console:** no form for this one.

### 6.12 Sound, Do Not Disturb, ringer

**Rule.** With target 35 or higher an app cannot switch Do Not Disturb off for the whole phone. Its channel passes only if the person has given access **before** the channel is created ([D NotificationManager]). Total silence mutes alarms too, and so does a Do Not Disturb without alarms. Changing a device setting needs knowledge, consent and an easy way back ([H 9888077]). Since Android 17 sound from the background needs a visible screen or a running foreground service; with target 37 also the exact alarm permission together with `USAGE_ALARM` ([D background audio]).

**Fits.** Yes, with text 5.3, `USAGE_ALARM`, and the old volume restored even when the app is killed in between: note the value before raising it, restore it at the next start. The silent ringer of the silent SOS is explained in 5.6 and put back the same way.

**Test on Android 17:** `adb shell cmd audio set-enable-hardening enable`. **Console:** no form.

### 6.13 Movement and crash detection

**Rule.** The health form wants a ticked box also from an app that uses health data for something else ([H 14738291]). A person's activity data is Google's own example ([H 12261419]), and `ACTIVITY_RECOGNITION` is on its list of permissions with such data ([H 13996367]). Reading an ordinary motion sensor needs no permission up to 200 Hz; in the background only a foreground service gets the values ([D sensors]).

**Decided.** No activity permission and no step counter in any build. Rest and movement come from the sensor for significant motion, which wakes the phone by itself and needs neither a permission nor a wake lock ([D motion sensors], [D Sensor]), from one geofence around the resting place and from the speed of the positions. Speed also switches the crash detector on; it reads the accelerometer at 100 Hz at most, only while driving. The price is a car trip noticed about a minute later.

**Words.** Crash detection "can miss a crash and can be wrong". Never "protects", no medical promise. **Console:** no form.

### 6.14 Microphone, photos, contacts, packages

- **Microphone.** Only while the person holds the button, never in the background, no service type `microphone`. No listening during an SOS; that would be a different app ([H 9888380]).
- **Photos.** The system's photo picker, no permission. `READ_MEDIA_*` would need its own declaration ([H 14115180]).
- **Contacts.** The system picker for one contact. From 2027-01-27 `READ_CONTACTS` is allowed only where the picker is not enough ([H 16965181]). For us it is.
- **Packages.** `<queries>` with the few intents we open (dialler, SMS, map, mail).

### 6.15 Health features

Applies only to a build with `FB_HEALTH=true`, on an account that may have it (section 2).

**Rule** ([H 12261419], [H 14738291]): the form names every health feature; the privacy policy covers the data; the store text says that the app is no medical device and does not diagnose, treat, cure or prevent anything; the app reminds people to ask a professional; nothing may mislead.

**Code.** Consent 5.5. The last sentence of 5.5 also stands under the list of medicines and on the health card's page. No advice on doses, no warnings about combinations, no "you should". A missed dose is told as a fact.

**Console.** *Medication and Treatment Management*; *Healthcare Services and Management* (health card, appointments); *Mental and Behavioral Health* (mood). Not *Emergency and First Aid*, not *Medical Device Apps*. Explanation, if asked:

> Users can enter medicines and times and get a reminder; close contacts they have chosen are told about a missed dose. Users can enter blood type, allergies and conditions for a card on their lock screen. Users can share one of five moods a day with their family. The app gives no medical advice and evaluates nothing.

### 6.16 Children

**Rule.** The declared age groups decide whether the Families policy applies. Several groups may be chosen only if the app is made for each of them. Pictures and words that appeal to children can overturn the declaration ([H 9893335], [H 9867159]). Apps only for children may not use precise location at all.

**Fits.** *Ours:* a role for 13 to 17 does not make the app one for children; no page says so either way. **Tick 13–15, 16–17, 18 and over.** Leave *Restrict minors* off. Ticking 9–12 would bring an age screen, reviewed libraries, chat that an adult switches on, and a longer review.

**What must be true.** Terms: an account from 13, founding a family from 18. The role reads "13–17 yaş". The adult who invites confirms to be the parent or guardian (3 m). The minor reads before joining what others will see. No birth date under 13 on the health card. No drawn children, toys or mascots in the store.

**Chat with minors:** a short reminder about safety online before their first message is cheap and answers a question before it is asked.

**Outside Google's rules, for a lawyer:** Türkiye has rules for "social network providers" and people under 15 since 2026-11-01 (Law 7578). Whether a closed family app is one is not settled. Brazil and some states of the USA demand age signals from the store. South Korea demands a licence for location services ([H 6223646]).

### 6.17 Chat, voice, photos, names

**Rule.** What people write for others in the app is user-generated content, also in a closed group. Needed are accepted terms that forbid objectionable content, reporting of content and people inside the app, blocking where two people write to each other, and somebody who acts ([H 9876937]). Terms must forbid sexual abuse and exploitation of children **expressly**; for an app without that ban the page speaks of immediate removal ([H 9878809]). The extra form on child safety standards is for the categories Social and Dating ([H 14747720]); we choose **Lifestyle**.

**Fits.** Report, block and accepted terms are in the contract. An account we suspend can no longer write, ask, ring or invite, but keeps its SOS, position and alerts: Google wants action against content and people who break the rules, not that somebody loses their protection (*ours*, say it openly if asked). A report with the reason "danger" says first that nobody reads it at once and shows the emergency number. Open: the reasons (3 f), the text of the terms, and people who read reports: harm to a child within 24 hours, everything else within 72 (*our own numbers, Google names none*).

**Reviewers look for the buttons.** Hold a message, or open a person's page. The reviewer notes describe both. **Rejected if** they are hard to find or lead only to an e-mail. **Fallback:** ready-made phrases only, no free text. That loses little time but a lot of the app.

### 6.18 Deletion, privacy policy, Data safety

**Deletion** ([H 13327111]). In the app **and** on a page that works without it. The page names the app, says what is deleted, what is kept and for how long, and that a running subscription must be cancelled at Google Play. Ours: on the person's account page in the app, and `https://www.fambrella.online/delete`.

**Privacy policy** ([H 9888076]). A public page, no PDF, not blocked in any country, with the name of the app and a contact. Linked in the console and in the app. Ours: `https://www.fambrella.online/privacy`, contact `support@fambrella.online`. It must name everything below, the disclosure of 5.1 included.

**Data safety** ([H 10787469]). *Collected* means that it leaves the phone. Service providers that work for us (hosting, mail) and what a person sends to their family do not count as *shared*. So: **nothing shared, everything encrypted on the way, deletion offered**.

| Data | Collected | Needed or optional | Purpose |
|---|---|---|---|
| Approximate and precise location | yes | optional | app functionality |
| Name, e-mail address, user ID | yes | needed | app functionality, account management; e-mail also developer communications |
| Phone number | yes | optional | app functionality |
| Other in-app messages, voice recordings, photos | yes | optional | app functionality |
| Contacts (the emergency contacts picked one by one) | yes | optional | app functionality |
| Calendar events | yes | optional | app functionality |
| Other user-generated content (lists, notes, places) | yes | optional | app functionality |
| App interactions, other actions (answers, last use as a sign of life) | yes | needed | app functionality |
| Diagnostics (battery, ringer, protection status) | yes | needed | app functionality |
| Device or other IDs (our own installation ID) | yes | needed | app functionality, fraud prevention and security |
| Purchase history | with the plan | optional | app functionality |
| Health info | only with `FB_HEALTH` | optional | app functionality |
| Crash logs, advertising ID, web history, files, installed apps, SMS | **no** | | |

Without Firebase and analytics the form gets shorter, not empty. *Fitness info* stays empty, because no steps are counted and no activity is recognised; "on foot" and "by car" in the history follow from the speed and are part of the location (*ours*). **The form also covers what libraries send**: with ML Kit in the build, *Device or other IDs* and *App info and performance* for *analytics* would have to be added (3 b). The full answers are in `store/console/data-safety.md`. **Rejected if** form, privacy policy and behaviour differ. That is checked by machine.

### 6.19 Access for reviewers

**Rule.** Sign-in details must always work, be reusable, work from every country and be written in English. A code sent by e-mail is not accepted as such; there must be a way around it. Paid functions must be open ([H 15748846], [H 9859455]). The app must behave the same for a reviewer and for everybody else ([H 9888077]).

**Fits.** With `REVIEW_ACCOUNTS`: the address gets no mail, the code is fixed. The simulated member lives only in that family, and we tell Google about it openly.

**Two accounts:** `play@review.fambrella.online` with the plan and all functions, `play-free@review.fambrella.online` without, to see the purchase screen. The codes are in the server's variable and in the console, never here.

**Words for the simulated member.** The reviewer writes one word into the family chat, in English or Turkish. The answer starts **15 seconds later**, so that there is time to lock the phone:

| Word | What the simulated member does |
|---|---|
| `siren` | sounds a siren on this phone, message "Test" |
| `sos` | starts an SOS that ends by itself after 2 minutes |
| `ask` / `sor` | asks "Nasılsın?" |
| `go` / `git` | walks for 5 minutes on the map, leaves a place and arrives at another |
| anything else | answers with these four words |

The texts for the form are in `store/console/reviewer.md`. **Rejected if** a code has expired, an attempt limit locks the account for long, or the server is being deployed. Test both accounts before every release.

### 6.20 Bundle

| Rule | Ours |
|---|---|
| Target level: 36 for phones, 35 for watches since 2026-08-31, for new apps and updates ([D target], [H 11926878]). The next step is usually at the end of August; no page names 2027 yet | 36 and 36 |
| 64-bit code | Flutter does it |
| **16 KB memory pages**: phone updates without them are blocked from 2027-02-01 ([D page sizes]), on the watch they have been required since 2026-09-15, 64 bit as well ([H 17492799]) | check every `.so`: `zipalign -c -P 16 -v 4 app.apk` and the bundle explorer. The repair for CameraX came only with 1.8 ([D camera]), one more reason for 3 b |
| Only app bundles, signed by Google. **Three** signing keys: all three SHA-256 values belong into `assetlinks.json`, with the upload key for own tests ([H 9842756]) | the website reads them from `ASSETLINKS_SHA256` |
| Memory: from 2027-02-15 at most 1 GB for a running service on phones with 4 GB, and more on larger ones; pictures 200 MB in the background ([H 18852573]) | no Flutter engine in the background |
| Code: with more than 10 MB of DEX at least 25 % each of shrinking, optimizing, obfuscating ([H 18852573]) | R8 on, no keep rules for whole packages |
| Advertising ID: declare; without the declaration releases are blocked ([H 6048248]) | *No*. Remove `AD_ID` with `tools:node="remove"` if a library brings it |

### 6.21 Wear OS

**Rule.** Own bundle on its own track, same package and same key, own review. `uses-feature android.hardware.type.watch`, `com.google.android.wearable.standalone` told truthfully. Square screenshots from 384 × 384 without frame or added text ([D wear packaging], [D wear quality], [H 13295490]).

**Fits.** Yes, with 3 k. Details:

- Wear OS knows neither `setFullScreenIntent()` nor the permission. An alert is a notification of the highest importance with vibration (`USAGE_ALARM`).
- A service `connectedDevice` for an SOS that is waiting would need its own declaration and a video of pairing. Use `shortService`, or an urgent `DataItem`.
- Notifications are off until the person allows them on the watch.
- The keep rule for the capabilities stands in `res/raw/keep.xml` in both modules; inside `values/` it is ignored.
- The tile never starts an SOS by itself, it opens the page to hold.
- The watch app must cope with a missing phone app and offer to install it.

**Order.** Phone app to production first. Then the watch, together with the sentence about Wear OS in the listing. A refused watch app can hold up changes of the listing; until it is repaired, take the watch release out ([H 9859654]).

### 6.22 Verification, tracks, review

- **Developer verification.** Since 2026-09-30 every package on Google Play must be registered. Google tries to do that by itself for new and existing apps; the console shows whether it worked ([H 16984799]). Outside Play the check starts worldwide some time in 2027; `adb install` stays free ([D verification]). Create the app early, so that the name `online.fambrella.app` is ours. **It can never be changed.**
- **Tracks.** Internal test: up to 100 people, at once, no forms needed at first. Closed test: all forms, full review. Production after that (2.4).
- **Time.** Hours to 7 days, with sensitive permissions longer ([H 9859751]). Leave a week between sending and any date.
- **Trader.** Every account must declare whether its owner acts as a trader under the law of the EEA and the UK, existing accounts by **2027-02-01**; otherwise Google can stop updates and remove apps in every country. From 2027-03-01 address and phone number of a private trader are shown everywhere ([H 17594752]). A wrong answer can cost the account. *Ours:* a first version without the plan avoids that question.
- **Contact in the listing:** `support@fambrella.online`, `https://www.fambrella.online`.

### 6.23 Play Billing

**Rule.** Digital functions in the app are sold through Google Play only, with no hint to another way of paying in app, listing or pages opened from the app ([H 9858738]). New apps need library 8 or 9; version 8 is accepted until 2027-08-31 ([D billing deprecation]). The server confirms a purchase within 3 days, otherwise Google pays the money back ([D billing integrate]).

**Fits.** `in_app_purchase` 3.3.1 brings library 8.0.0: enough for the start. Version 9 needs Flutter 3.44, so plan that update before summer 2027.

- One subscription `family_plus` with the base plans `monthly` and `yearly`, renewed automatically. No free trial at the start: with a trial the Flutter plugin shows the price of the free phase as the price.
- **Google offers developers no family sharing of a subscription.** One person buys, our server gives the plan to the family. One purchase token belongs to one family. Never write "Google Play family sharing".
- The purchase screen shows price, period, renewal, how to cancel, what stays free, and a clear way to close it, translated. Settings have "Aboneliği yönet". Not shown to 13–17 and never beside an alert.
- SOS, siren, location and check-in stay free. Only the length of the history costs money.
- The states come from `purchases.subscriptionsv2.get`, asked by a daily job and at every app start. Google's push for this (Pub/Sub) is recommended, not compulsory; we go without. *Resubscribe*, *Pause* and promotion codes stay off, so nothing begins without the app.
- **Link-out programs** exist in the EEA, UK, USA, Türkiye and other places. We join none: Google keeps most of its share and we would have to handle cards, tax and refunds.

**Rejected if** the renewal or the way to cancel is missing, or a help page names a price elsewhere.

### 6.24 A new phone without typing

**Rule.** From April 2027 an app with sign-in must sign the person in on a new Android phone without typing, through the Restore Credentials API. Flutter apps are included, watches are not. Otherwise visibility and publishing can suffer ([H 17492799], [D restore]).

**Code.** `androidx.credentials:credentials:1.6.0`; a key after sign-in, a check at the first start, deletion at sign-out; WebAuthn endpoints on the server. For a safety app also: the old phone stops being the main device, and all devices are told, as with every sign-in.

### 6.25 The listing

- Title 30, short description 80, full description 4000 characters. No "best", "free", "new", no prices, no call to install in title and short text ([H 9866151], [H 9898842]).
- The short text hints at constant location, the full text contains the main sentence of 5.1, one screenshot shows the map ([H 9799150]).
- Emergencies: "Fambrella does not replace the emergency services and does not call them by itself." Stated early in the text, not at the end.
- Screenshots show the real app with invented people, at most 20 % of the picture is text.
- Category **Lifestyle**. *Medical* and *Health & Fitness* ask for the wrong questions, *Social* brings the child safety form.

## 7. App content, answers in short

| Form | Answer |
|---|---|
| Privacy policy | `https://www.fambrella.online/privacy` |
| Ads | No |
| Sign-in details | two accounts, `store/console/reviewer.md` |
| Content rating (IARC) | communication app; people interact, share location, buy digital goods; no violence, sex, gambling. `store/console/content-rating.md` |
| Target audience | 13–15, 16–17, 18 and over; does not appeal to children |
| Trader status, terms of service | as declared for the account; `https://www.fambrella.online/en/terms` |
| Data safety | 6.18, `store/console/data-safety.md` |
| Advertising ID | No |
| Government app, financial features, news | No |
| Health apps | `FB_HEALTH=false`: no health features. `true`: 6.15 |
| Location permissions | 6.1, 6.2 |
| Foreground service permissions | 6.3, two entries |
| Full-screen intent | No |
| SMS and call log | 6.8 |
| Child safety standards | only if shown; `store/console/child-safety.md` |

## 8. Dates

| Date | What | For us |
|---|---|---|
| 2026-08-31 | target 36, watch 35 | done |
| 2026-09-30 | packages must be registered | with the first app entry |
| **2027-01-27** | new location policy with a form for precise location; contacts only through the picker; geofences are no reason for a foreground service ([H 16965181], [H 16909972]) | 6.1, 6.2; geofences only through `GeofencingClient` |
| **2027-02-01** | no phone update without 16 KB pages ([D page sizes]); trader declaration for every existing account ([H 17594752]) | 6.20, 6.22, **1.2** |
| **2027-02-15** | memory and code size ([H 18852573]) | 6.20 |
| 2027-03-01 | contact data of traders shown everywhere; in the EEA and the UK the listing names the developer instead of Google as the one who offers the app ([H 17594752]) | terms |
| **April 2027** | signed in without typing on a new phone | 6.24 |
| 2027-08-31 | end of billing library 8; probably target 37 (*not confirmed*) | update Flutter before summer |
| 2027 | verification of developers outside Play, worldwide | |

Google's own list: [Policy deadlines].

## 9. Open and contradictory

**Pages that disagree, and what we follow**

| | One page | Another | We follow |
|---|---|---|---|
| Consent on the disclosure | [H 9799150]: Android's question is enough | [H 9888076]: the person must agree by an action | the stricter one, two buttons |
| Wake locks | [H 9844486]: 3 hours | [D wakelock]: 2 hours, enforced | 2 hours |
| Organisation account | text: when creating an account | summary: whoever offers health services | do not count on an exception |
| "Wear OS" in the listing | [D wear packaging]: its absence is a common reason for refusal | [D wear quality]: duty removed in 2026 | mention it |
| Monitoring flag | [H 12955211]: `child_monitoring` | [D application element]: `parental_control` | we set none |

**Not confirmed on any page**

1. Whether one ticked health feature is enough for the demand of an organisation account, and how old accounts are treated.
2. Whether an account with apps in production must repeat the closed test. The page names no exception.
3. How often `specialUse` is refused for a permanent connection. I found no Google page with examples of refusals.
4. Whether a family app with a role for 13 to 17 is ever read as a monitoring app.
5. How long the reviews for SMS and for Wear OS take; for sensitive permissions Google speaks of weeks.
6. The target level for August 2027.
7. Whether the battery exemption alone keeps the siren audible with target 37.
8. Whether Turkish law sees us as a social network provider.

Threads in Google's forum could not be read again for checking (a test for robots), so what is marked *community* is a hint only.

## 10. What could get us rejected

A refusal costs days and leaves the account unharmed (2.3). Only number 8 can take a published app down at once.

| | Risk | How likely | Way out |
|---|---|---|---|
| 1 | The reviewer cannot sign in or sees an empty family | high if untested | 6.19; try it from another network before every release |
| 2 | `specialUse` for a permanent connection | medium to high | better text and video, then `FB_SPECIAL_USE=false` |
| 3 | Background location: disclosure, video or listing incomplete | medium | 5.1, 6.1, send again |
| 4 | `SEND_SMS` refused because of the locator | medium | `FB_SEND_SMS=false` |
| 5 | Health features on a personal account | high if included | section 2 |
| 6 | Website or privacy policy describes something the build does not have, or the other way round | medium | one switch for all (2.6) |
| 7 | Read as a monitoring app | low since the lock is gone, costly if it happens | 6.7 |
| 8 | Reporting or blocking not found, terms without the ban on child abuse | medium until the terms are changed | 6.17 |
| 9 | Data safety does not match the libraries | high with `mobile_scanner`, low without | 3 b |
| 10 | Watch app cannot reach the phone | medium | `keep.xml`, test with release builds, watch after the phone |
| 11 | Purchase screen unclear, or "Plus" mentioned where nothing can be bought | low | 3 l, 6.23 |

## 11. Sources

All read on 2026-12-30. The pages of Play Console Help and the policy pages show no date of their own. The print view of the whole policy ([H 18977446]) says it is in effect since 2026-12-09.

**Play Console Help**

| | Page |
|---|---|
| [H 6048248] | Advertising ID |
| [H 6223646] | Requirements for distributing apps in specific countries/regions |
| [H 6230247] | Transfer apps to a different developer account |
| [H 9214102] | Declare permissions for your app |
| [H 9799150] | Understanding location in the background permissions |
| [H 9842756] | Use Play App Signing |
| [H 9844486] | Monitor your app's technical quality with Android vitals |
| [H 9858738] | Payments |
| [H 9859455] | Prepare your app for review |
| [H 9859654] | Control when app changes are reviewed and published |
| [H 9859751] | Publish your app |
| [H 9866151] | Add preview assets to showcase your app |
| [H 9867159] | Manage target audience and app content settings |
| [H 9876937] | User Generated Content |
| [H 9878809] | Child Endangerment |
| [H 9888076] | User Data |
| [H 9888077] | Deceptive Behavior |
| [H 9888170] | Permissions and APIs that Access Sensitive Information |
| [H 9888380] | Malware |
| [H 9893335] | Google Play Families Policies |
| [H 9898842] | Metadata |
| [H 9899234] | Enforcement Process |
| [H 10144311] | User Data |
| [H 10208820] | Use of SMS or Call Log permission groups |
| [H 10787469] | Provide information for Google Play's Data safety section |
| [H 10788890] | Play Console Requirements |
| [H 10841920] | Verify your developer identity information |
| [H 11926878] | Target API level requirements for Google Play apps |
| [H 12261419] | Health Content and Services |
| [H 12955211] | Use of the isMonitoringTool Flag |
| [H 13205715] | Verify your website |
| [H 13295490] | Manage different form factor releases on dedicated tracks |
| [H 13327111] | Understanding Google Play’s app account deletion requirements |
| [H 13392821] | Understanding foreground service and full-screen intent requirements |
| [H 13628312] | Required information to create a Play Console developer account |
| [H 13634885] | Choose a developer account type |
| [H 13634888] | Verification FAQ for organisations |
| [H 13996367] | Health app categories and additional information |
| [H 14115180] | Understanding Restricted Permissions with minimum scope alternatives |
| [H 14151465] | App testing requirements for new personal developer accounts |
| [H 14738291] | Provide information for the Health apps declaration form |
| [H 14747720] | Learning more about our Child Safety Standards policy |
| [H 14993590] | Policy announcement: July 17, 2024 |
| [H 15748846] | Requirements for providing sign in details for review |
| [H 16260648] | Update developer identity details managed by a Google payments profile |
| [H 16558241] | Permissions and APIs that Access Sensitive Information |
| [H 16559646] | Device and Network Abuse |
| [H 16909972] | Preview: Permissions and APIs that Access Sensitive Information |
| [H 16965181] | Preview: Understanding foreground service and full-screen intent requirements |
| [H 16984799] | Registering Play package names |
| [H 17033915] | Minimum Scope: Foreground Location Access and the Location Button |
| [H 17492799] | Play Console technical quality requirements |
| [H 17594752] | Trader status declaration |
| [H 18852573] | Preview: Memory Usage Optimization |
| [H 18977446] | Developer Program Policy |

**Android and Google for Developers**

| | Page | Last updated |
|---|---|---|
| [D 14 all apps] | Behavior changes: all apps | 2026-12-24 |
| [D 15 behaviour] | Behavior changes: Apps targeting Android 15 or higher | 2026-12-24 |
| [D 16 all apps] | Behavior changes: all apps | 2026-12-24 |
| [D application element] | `<application>` | 2026-12-17 |
| [D background audio] | Background audio hardening | 2026-12-24 |
| [D background permission] | Request background location | 2026-12-24 |
| [D bg-start] | Restrictions on starting a foreground service from the background | 2026-12-24 |
| [D billing deprecation] | Google Play Billing Library version deprecation | 2026-12-21 |
| [D billing integrate] | Integrate the Google Play Billing Library into your app | 2026-12-23 |
| [D bundle] | Configure the base module | 2026-12-01 |
| [D camera] | CameraX | 2026-12-28 |
| [D code-optimization] | DEX code optimization | 2026-12-16 |
| [D core quality] | Core app quality guidelines | 2026-12-02 |
| [D doze] | Optimize for Doze and App Standby | 2026-10-22 |
| [D exact alarms] | Schedule exact alarms are denied by default | 2026-12-22 |
| [D handle-user-stopping] | Handle user-initiated stopping of apps running foreground services | 2026-12-24 |
| [D location permissions] | Request location permissions | 2026-12-24 |
| [D motion sensors] | Motion sensors | 2026-12-24 |
| [D NotificationManager] | NotificationManager | 2026-12-17 |
| [D page sizes] | Support 16 KB page sizes | 2026-12-09 |
| [D restore] | About Restore Credentials | 2026-12-24 |
| [D Sensor] | Sensor | 2026-12-17 |
| [D sensors] | Sensors Overview | 2026-12-24 |
| [D service-types] | Foreground service types | 2026-12-24 |
| [D target] | Meet Google Play's target API level requirement | 2026-12-24 |
| [D timeout] | Foreground service timeouts | 2026-12-24 |
| [D verification] | Android developer verification | 2026-11-30 |
| [D vitals] | Android vitals | 2026-12-17 |
| [D wakelock] | Excessive partial wake locks | 2026-12-01 |
| [D wakeup] | Excessive wakeups | 2026-11-13 |
| [D wear packaging] | Package and distribute Wear OS apps | 2026-12-09 |
| [D wear quality] | Wear OS app quality | 2026-08-06 |
| [ML Kit] | Data disclosure of the ML Kit libraries | 2026-07-15 |
| [Distribution agreement] | Google Play Developer Distribution Agreement | 2026-02-24 (in effect) |

[H 6048248]: https://support.google.com/googleplay/android-developer/answer/6048248
[H 6223646]: https://support.google.com/googleplay/android-developer/answer/6223646
[H 6230247]: https://support.google.com/googleplay/android-developer/answer/6230247
[H 9214102]: https://support.google.com/googleplay/android-developer/answer/9214102
[H 9799150]: https://support.google.com/googleplay/android-developer/answer/9799150
[H 9842756]: https://support.google.com/googleplay/android-developer/answer/9842756
[H 9844486]: https://support.google.com/googleplay/android-developer/answer/9844486
[H 9858738]: https://support.google.com/googleplay/android-developer/answer/9858738
[H 9859455]: https://support.google.com/googleplay/android-developer/answer/9859455
[H 9859654]: https://support.google.com/googleplay/android-developer/answer/9859654
[H 9859751]: https://support.google.com/googleplay/android-developer/answer/9859751
[H 9866151]: https://support.google.com/googleplay/android-developer/answer/9866151
[H 9867159]: https://support.google.com/googleplay/android-developer/answer/9867159
[H 9876937]: https://support.google.com/googleplay/android-developer/answer/9876937
[H 9878809]: https://support.google.com/googleplay/android-developer/answer/9878809
[H 9888076]: https://support.google.com/googleplay/android-developer/answer/9888076
[H 9888077]: https://support.google.com/googleplay/android-developer/answer/9888077
[H 9888170]: https://support.google.com/googleplay/android-developer/answer/9888170
[H 9888380]: https://support.google.com/googleplay/android-developer/answer/9888380
[H 9893335]: https://support.google.com/googleplay/android-developer/answer/9893335
[H 9898842]: https://support.google.com/googleplay/android-developer/answer/9898842
[H 9899234]: https://support.google.com/googleplay/android-developer/answer/9899234
[H 10144311]: https://support.google.com/googleplay/android-developer/answer/10144311
[H 10208820]: https://support.google.com/googleplay/android-developer/answer/10208820
[H 10787469]: https://support.google.com/googleplay/android-developer/answer/10787469
[H 10788890]: https://support.google.com/googleplay/android-developer/answer/10788890
[H 10841920]: https://support.google.com/googleplay/android-developer/answer/10841920
[H 11926878]: https://support.google.com/googleplay/android-developer/answer/11926878
[H 12261419]: https://support.google.com/googleplay/android-developer/answer/12261419
[H 12955211]: https://support.google.com/googleplay/android-developer/answer/12955211
[H 13205715]: https://support.google.com/googleplay/android-developer/answer/13205715
[H 13295490]: https://support.google.com/googleplay/android-developer/answer/13295490
[H 13327111]: https://support.google.com/googleplay/android-developer/answer/13327111
[H 13392821]: https://support.google.com/googleplay/android-developer/answer/13392821
[H 13628312]: https://support.google.com/googleplay/android-developer/answer/13628312
[H 13634885]: https://support.google.com/googleplay/android-developer/answer/13634885
[H 13634888]: https://support.google.com/googleplay/android-developer/answer/13634888
[H 13996367]: https://support.google.com/googleplay/android-developer/answer/13996367
[H 14115180]: https://support.google.com/googleplay/android-developer/answer/14115180
[H 14151465]: https://support.google.com/googleplay/android-developer/answer/14151465
[H 14738291]: https://support.google.com/googleplay/android-developer/answer/14738291
[H 14747720]: https://support.google.com/googleplay/android-developer/answer/14747720
[H 14993590]: https://support.google.com/googleplay/android-developer/answer/14993590
[H 15748846]: https://support.google.com/googleplay/android-developer/answer/15748846
[H 16260648]: https://support.google.com/googleplay/android-developer/answer/16260648
[H 16558241]: https://support.google.com/googleplay/android-developer/answer/16558241
[H 16559646]: https://support.google.com/googleplay/android-developer/answer/16559646
[H 16909972]: https://support.google.com/googleplay/android-developer/answer/16909972
[H 16965181]: https://support.google.com/googleplay/android-developer/answer/16965181
[H 16984799]: https://support.google.com/googleplay/android-developer/answer/16984799
[H 17033915]: https://support.google.com/googleplay/android-developer/answer/17033915
[H 17492799]: https://support.google.com/googleplay/android-developer/answer/17492799
[H 17594752]: https://support.google.com/googleplay/android-developer/answer/17594752
[H 18852573]: https://support.google.com/googleplay/android-developer/answer/18852573
[H 18977446]: https://support.google.com/googleplay/android-developer/answer/18977446
[D 14 all apps]: https://developer.android.com/about/versions/14/behavior-changes-all
[D 15 behaviour]: https://developer.android.com/about/versions/15/behavior-changes-15
[D 16 all apps]: https://developer.android.com/about/versions/16/behavior-changes-all
[D application element]: https://developer.android.com/guide/topics/manifest/application-element
[D background audio]: https://developer.android.com/about/versions/17/changes/bg-audio
[D background permission]: https://developer.android.com/develop/sensors-and-location/location/permissions/background
[D bg-start]: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
[D billing deprecation]: https://developer.android.com/google/play/billing/deprecation-faq
[D billing integrate]: https://developer.android.com/google/play/billing/integrate
[D bundle]: https://developer.android.com/guide/app-bundle/configure-base
[D camera]: https://developer.android.com/jetpack/androidx/releases/camera
[D code-optimization]: https://developer.android.com/google/play/vitals/code-optimization
[D core quality]: https://developer.android.com/docs/quality-guidelines/core-app-quality
[D doze]: https://developer.android.com/training/monitoring-device-state/doze-standby
[D exact alarms]: https://developer.android.com/about/versions/14/changes/schedule-exact-alarms
[D handle-user-stopping]: https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping
[D location permissions]: https://developer.android.com/develop/sensors-and-location/location/permissions
[D motion sensors]: https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion
[D NotificationManager]: https://developer.android.com/reference/android/app/NotificationManager
[D page sizes]: https://developer.android.com/guide/practices/page-sizes
[D restore]: https://developer.android.com/identity/sign-in/restore-credentials
[D Sensor]: https://developer.android.com/reference/android/hardware/Sensor
[D sensors]: https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview
[D service-types]: https://developer.android.com/develop/background-work/services/fgs/service-types
[D target]: https://developer.android.com/google/play/requirements/target-sdk
[D timeout]: https://developer.android.com/develop/background-work/services/fgs/timeout
[D verification]: https://developer.android.com/developer-verification/guides
[D vitals]: https://developer.android.com/topic/performance/vitals
[D wakelock]: https://developer.android.com/google/play/vitals/excessive-wakelock
[D wakeup]: https://developer.android.com/google/play/vitals/wakeup
[D wear packaging]: https://developer.android.com/training/wearables/packaging
[D wear quality]: https://developer.android.com/docs/quality-guidelines/wear-app-quality
[ML Kit]: https://developers.google.com/ml-kit/android-data-disclosure
[Distribution agreement]: https://play.google/developer-distribution-agreement.html
[Policy deadlines]: https://support.google.com/googleplay/android-developer/table/12921780
