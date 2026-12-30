# Screens

The reference pictures are in `C:\src\fb-build\design\png\<slice>\<screen>[-dark|-ar|-big|-en].png` (360 x 800), the contact sheets in `C:\src\fb-build\design\sheets`. They are photographed from `design/`: `node design/shoot.mjs map/home`. This page says what a picture cannot show. Sizes are logical pixels, colours and type roles those of `docs/DESIGN.md`.

## The hand

What all screens share. If a screen of yours breaks one of these, it is probably the screen.

1. **Two lines carry everything**: the margin at 20 and a second line at **76** (20 + 44 + 12). A time (44 wide, tabular) or a face of 44 stands on the first, the words on the second. Rows with an icon use 60 (20 + 24 + 16). There is no third line.
2. **One lit thing.** Yellow says "this is now": the selected panel at home, the current entry in Bugün, the message not heard yet, the tile with news in the big-button mode. Nothing is lit on emergency screens. If nothing is now, nothing is yellow.
3. **The title says it.** Where it can, the title is the answer ("Zeynep okulda", "2 saniye basılı tut") and not the name of the screen.
4. **Lists breathe instead of being ruled.** Entries with a time have no lines between them, only space (10 above and below). Rows that lead somewhere or switch something have a hairline that starts where the words start.
5. **Buttons**: 56 high at the lower edge of a screen or sheet, `dense` (40, touch 48) inside a list. One filled button per screen.
6. **Edges**: icons at the end of a bar stop with their ink at the margin, so their 48 px box lies 4 px from the edge of the screen.
7. **People are faces, not words.** Who is concerned stands as small faces at the end of a row (28, overlapping by a quarter), without a list of names.
8. **Large text** (above 1.15): five round actions become rows of three; what stood at the end of a big tile goes below its word; times stay on one line. Nothing is shortened with dots except a name in the canopy.

## f-family, the first minutes

One umbrella leads through all of it (`FbUmbrella`: three panels of 120, arch 22 deep, ribs that lean in by 0.55; the same drawing as the canopy, hanging lower). It opens on the welcome screen, holds your own panel as soon as you have a name, fills with the family, and in the end goes up and is the canopy of home. Between two steps it moves with 350 ms, faces come in with the soft spring, with reduced motion it fades. Titles sit where the thumb is, the button is always in the same place, 32 from the lower edge. Every page has a way back except the first and the last.

### `family/welcome`
Umbrella down to 392, lit panel at the end as in the mark. Word mark (88 wide, a signature and not a headline), 20, the tagline as `display`, 28, "Başla", 12, one `caption` line with the two links: "Başlayarak Kullanım Koşulları ve Gizlilik Politikası metinlerini kabul edersin." / "By starting you accept the Terms of Use and the Privacy Policy." Language at the start on the dark cloth, taken from the phone, opens a sheet with the seven names, each in its own language, applied at once. Nothing to swipe through, no feature list.

### `family/address`, `family/address-again`, `family/code`
- The keyboard is open from the start. A likely typing mistake is offered below the field as a link, 48 high, never corrected by itself.
- Signed in before and signed out: "Tekrar hoş geldin", no arrow, and **SOS** as a ring of 48 (1.5 in `sos`) where the arrow is not. It opens the hold button and works without signing in.
- Code: six boxes of 60 as one field, always from left to right. The line below says one thing at a time: "Yeni kod 0:42 sonra", then "Gelmedi mi? Spam klasörüne de bak. **Yeniden gönder**". Wrong: the boxes get the error outline and empty themselves, "Bu kod doğru değil, 3 hakkın kaldı" (`triesLeft`); expired or after the fifth wrong try, which the server answers alike: "Bu kod artık geçerli değil. **Yeni kod gönder**". The sixth digit sends, there is no button.

### `family/name`
"Ailen sana ne diyor?" / "What does your family call you?" The panel above is what the family will see and changes with every letter; before the first letter the face is empty. Tapping the face or the camera (30, on its lower edge) takes or picks a photo, entirely optional. First name only.

### `family/start`
"Merhaba Ayşe", two ways: "Aile kur", "Davetim var" (code or camera). Skipped when a link opened the app: then the invitation follows directly.

### `family/invited`, `family/invited-child`, `family/share`
- Before joining the server tells only who invites, to which family, as what, and the name prepared for me. So the umbrella (196 deep, faces 72) shows two: the one who invites, lit in the middle, and next to them **my place**, an empty ring of 1.5 with my name below. "Kabul et" joins with sharing off, my face falls into the ring and the family fills the canopy; only then comes the next page. Title "Ayşe seni çağırıyor" / "Ayşe invites you", line "Bizimkiler ailesine, aile büyüğü olarak". Only *elder* and *13–17 yaş* get the list of what admins may do, in whole sentences; for an adult the page is title, line and buttons. With larger text everything above the two buttons scrolls, the umbrella too.
- Sharing is the next page and a decision of its own: one row and one switch per person, below the name "Tam konum", "Yaklaşık konum" or "Kapalı"; tapping the row opens the three choices. **The button says what will happen**: "3 kişiyle paylaş", with nobody "Paylaşmadan devam et". Everything starts exact, for a caregiver everything starts off. Whoever closes the app on this page shares with nobody, because joining came first; the page comes back at the next start.

### `family/location-1`, `family/location-2`: the disclosure
Wording from `location-disclosure.md`. Title, then the main sentence as `heading` in weight 500, larger than everything after it. The three questions stand in `label` and `ink`, their answers run on in `body` and `inkSoft`, 12 apart, like a letter: no icons, no boxes, no picture, no step count. The two buttons stand next to each other, "Şimdi değil" as wide as it needs, so that the whole text fits on 360 x 800 without scrolling; larger text scrolls under them. Step 2 keeps the upper half still and only exchanges the lower one; the words to look for on Android's page stand on a yellow pill instead of in quotation marks, and for a screen reader the quotation marks stay.

### `family/permission-notifications`, `family/permission-battery`
One picture (232), the gain as the title, one sentence about what does not work without it, the button in words ("Bildirimlere izin ver", not "Tamam"), "Şimdi değil". The number at the end of the bar says how many are left. The battery page is the important one: there is no push service behind us.

### `family/protected`
"Şemsiyen açık" / "Your umbrella is open". Everybody who is there hangs in the umbrella. What is missing stands as one row with its button, at most two, never as a warning; the rest is under "Koruma durumu". Then the umbrella goes up and home appears below it.

## f-map

### `map/home`: where is this person, since when, and what can I do

Canopy, map, sheet at its middle height (0.5), tab bar.

- **Canopy.** The lower edge of every panel is an **arch**: concave, the tips point down, exactly the lit panel of the logo. Depth `clamp(panel width x 0.17, 12, 18)`; the seam ends at clock + 8 + 48 + 6 + name line + 5 + depth; the lit panel hangs 8 lower with the same arch. Tips are softened by a round line join of 2.5. Panels are 80 wide when there are more than four, so that half a panel at the edge says "there is more".
- **Order**: the others as the family ordered them, me last, then "Davet et".
- **The umbrella turns**: the lit panel always comes to the middle of the screen (350 ms), above its person on the map, whose marker stands on the same axis. So the yellow never lies under the white clock, also for the first and the last person; beyond the ends hangs plain cloth. With nobody lit the first panel starts at the edge.
- **Nobody lit** means everybody: the map shows the family. You get there by tapping the lit panel again, the x in the sheet, or Android's back. There is no button on the map at rest; "centre again" (48, white, 20 from the edge, 12 above the sheet) appears only after the map was moved by hand.
- **Sheet**: title and one line (see below), 20, five round actions from margin to margin, 24, "Bugün" with an arrow to the whole day, then stays and moves, newest first. Stays in `ink`, moves in `inkSoft` with their duration at the end. The first stay of the day is called "Gece".
- **Moves**: the camera follows the lit person with 350 ms, the point lands in the middle of the free part of the map, not in the middle of the screen. Only the list scrolls; title and actions stay.
- **Left out**: battery icon, "live" badge, address, speed, buttons on the map, a card around the list.

### `map/home-named`, `map/home-lines`: the two lines about a person

A name never meets a suffix or a verb form that has to agree with it. So there are exactly two titles:

- **Sentence**, only with words that are ours: a place of the kind home, school or work that still has its standard name, and "on the way". `{name} evde`, `{name} okulda`, `{name} işte`, `{name} yolda`.
- **Name alone**, for everything else. What was the end of the sentence now opens the line, exactly as the family wrote it, never bent: "Spor salonu, 40 dakikadır".

The line always has the same order: *where or what, since when* · *battery*. A part that is unknown is left out. No icons, no badges, no second line. Battery at 15 % or less is `warn`, that is all. If it does not fit it wraps at the " · ".

| State | Title | tr | en | de | ar |
|---|---|---|---|---|---|
| home, school, work | sentence | 5 saattir · Pil %64 | For 5 hr · Battery 64% | Seit 5 Std. · Akku 64 % | منذ 5 ساعات · البطارية 64% |
| moving | sentence | 12 dakikadır · Pil %71 | For 12 min · Battery 71% | Seit 12 Min. · Akku 71 % | منذ 12 دقيقة · البطارية 71% |
| place with its own name | name | Spor salonu, 40 dakikadır · Pil %58 | Spor salonu, for 40 min · Battery 58% | Spor salonu, seit 40 Min. · Akku 58 % | Spor salonu، منذ 40 دقيقة · البطارية 58% |
| anywhere else | name | Evden 1,2 km, 20 dakikadır · Pil %71 | 1.2 km from home, for 20 min · Battery 71% | 1,2 km von zu Hause, seit 20 Min. · Akku 71 % | 1.2 كم من البيت، منذ 20 دقيقة · البطارية 71% |
| position older than 5 min | name | Okul, 45 dk önce · Pil %64 | School, 45 min ago · Battery 64% | Schule, vor 45 Min. · Akku 64 % | المدرسة، قبل 45 دقيقة · البطارية 64% |
| approximate | name | Yaklaşık konum · Pil %80 | Approximate location · Battery 80% | Ungefährer Standort · Akku 80 % | الموقع التقريبي · البطارية 80% |
| switched off by them | name | Konum kapalı | Location off | Standort aus | الموقع مغلق |
| switched off by me | name | Konumun ona kapalı | Your location is off for them | Dein Standort ist für sie oder ihn aus | موقعك مغلق له |
| phone off | name | Telefon kapalı, 45 dakikadır · Pil %3 | Phone off, for 45 min · Battery 3% | Handy aus, seit 45 Min. · Akku 3 % | الهاتف مغلق، منذ 45 دقيقة · البطارية 3% |
| nothing heard | name | Ulaşılamıyor, 50 dakikadır · Pil %22 | Unreachable, for 50 min · Battery 22% | Nicht erreichbar, seit 50 Min. · Akku 22 % | تعذّر الوصول، منذ 50 دقيقة · البطارية 22% |

The sentences in the other languages: en "is at home, at school, at work, on the way"; de "ist zu Hause, in der Schule, bei der Arbeit, unterwegs" (may take two lines, the actions move down); ar "في البيت، في المدرسة، في العمل، في الطريق". None of them depends on gender or number. Arabic avoids verbs in the state lines for the same reason ("الموقع مغلق", not "he switched off"). Names and place names stand in bidi isolates, because a Latin name may sit inside an Arabic line and the other way round. "Older than 5 minutes" counts only while moving; a person who has been at school for hours has a fresh stay, not an old point, until the phone has been silent for 30 minutes.

## f-daily

### `daily/today`: what needs me now, and what comes next

- The date is the title. One list in the order of the day: doses, appointments, then after 12 more pixels the tasks without a time, their circle on the first line where the others have their time. After 32: "Bugün nasılsın?" with five faces of 48 from margin to margin.
- **Exactly one entry is lit**: the time in a yellow pill (radius 12, 4 above and below, 7 at the sides, `label`), its title grows to `heading`, and it opens its action. Lit is what needs an answer now: a question, a running trip or timer (above the list, without a time), a dose that is due, otherwise the next entry within the hour. After "Aldım" the entry turns quiet, the light moves on.
- Past entries are `inkSoft` with a small tick. At most one stands above the lit one; if more are done they fold into one line, "3 tamamlandı", so that what matters is always the first or second line. A missed dose never folds: its time is `warn` and it keeps "Aldım".
- When the mood is given the row disappears and "Bugün nasılsın?" shows the chosen face with "değiştir". Appointments show who takes part, not me.
- **Left out**: section titles, icons per kind, a progress ring, the feed (it lives in the family sheet and in Menü).
- Empty: the date, one line "Bugün sakin", and the mood.

### `daily/simple`: one screen for somebody of eighty

- Day and date as the title, then five tiles of the same height with 12 between, at least 96: İyiyim, Ara, Mesajlar, İlaçlarım, Yardım iste. Icon 40, word 26. The first tile is the one main action (`action`), the last one is red.
- What is new stands at the end of the tile, large: faces, "2 yeni", the time of the next dose. Only one of them is lit: a due dose before new messages.
- "Ara" and "Ailem" are one tile: the people with picture and place in words, one call button each. That is why there are five tiles and not six.
- Larger text: the list scrolls, "Yardım iste" stays at the lower edge.
- The gear is quiet, 48, and opens a question before anything changes: "Büyük butonlardan çıkılsın mı?"
- A tap answers at once in words and with a sound: "Ailene haber verildi", the whole tile, for 3 seconds.

## f-sos

### `sos/rest`: help is one press away

- What to do stands **above** the button, where the hand does not cover it. The button is 216, its centre slightly below the middle for the thumb.
- **The family stands above it as an umbrella**: faces of 40 on an arc of radius 150 around the centre of the button, 30 degrees apart, closer when there are more than five, at most nine, the last one "+3". Those are the people who will be alerted. The same faces stay in place when the SOS runs and then say who has seen it and who is coming.
- While pressed the ring closes between button and faces (10 outside, 4 wide). Let go early: the title says "Biraz daha uzun bas" for 3 seconds.
- Below, quiet: "Sessiz SOS" (opens its own page) and "Acil çağrı" with the number of the country at the end. The number stands alone, because a suffix would have to change with it.
- In the tab bar the red circle becomes an outline on this screen: it moved up, there are not two.
- Nothing is yellow here.

### The emergency language: two shapes for everything

**Something round with the family above it** (`FbShelter`): a disc of 216 to press or to read, faces of 40 on an arc of radius 150. What happened to a person is told by the face:

| State | Face | tr | en |
|---|---|---|---|
| not reached yet | pale (50 %) | Gönderiliyor | Sending |
| reached | full colour | Ulaştı | Delivered |
| seen | tick, `safe` | Gördü | Seen |
| coming | 56 instead of 40, moved in to radius 134 so that it leans on the disc, runner in `safe` | Geliyor | Coming |
| by text message | pale, message sign | SMS gönderildi | Text message sent |
| not reachable | pale, no-signal sign | Ulaşılamadı | Not reached |

A face changes with 200 ms, coming moves in with the soft spring. Tapping a face opens its state in words with a call button. Below the disc stands one sentence, only for what the faces do not make obvious.

**One panel of the umbrella as wide as the phone** (full-screen alerts over the lock screen, built by `n-alert`): the panel hangs down to 55 % of the height, its arch 44 deep, tips at the edges of the screen; with a single button it hangs down to 65 %. In it, centred: the face of 112 with a ring of 4 in the text colour, the answer as `display` in at most two balanced lines, one line in `heading` 500. Under the arch the answers: 72 high, radius 20, `heading`, 12 apart, 36 from the lower edge, the likely one first. **Red panel: somebody is in danger. Yellow panel: somebody asks for you.** There is no third kind. The panel breathes slower than once a second, with reduced motion it stands still. Everything else on the screen is empty.

### `sos/practice`: the first visit

The same picture with an empty disc. The ring closes, the faces answer one after the other as they would in earnest, then "Böyle çalışır." and the real page. Can be repeated from Menü.

### `sos/running`, `sos/running-sms`: does somebody know?

- The composition of `sos/rest` stays where it is; the disc is no longer a button, so it loses its fill: `sosSoft`, a ring of 4, the time since the start in 64 px tabular figures, "SOS açık" below. The ring breathes.
- The title is always the best news so far: "Gönderiliyor", "Ailene ulaştı", "Nermin gördü" or "3 kişi gördü", "Ayşe geliyor" or "2 kişi geliyor". Its line: "4 dakika uzakta". Without internet: "SMS gönderiliyor", then "SMS gitti". If nobody was reached after 20 s: "Henüz kimseye ulaşılamadı", and the line sends you to the red button.
- "Acil çağrı 112" is the one filled button. "Güvendeyim" has to be **held** for 2 s, the button fills from the start side, then the phone asks for its own lock, if it has one; a short tap turns its label into "Basılı tut" for 3 s. Afterwards a toast says "Ailen güvende olduğunu biliyor" with "Yanlışlıkla bastım" as its action.
- No tab bar. Android's back leaves the page, the SOS goes on: a red strip "SOS açık · 1:24" under the clock of every screen leads back.
- Never an error message here. What does not work is said as what happens instead.

### `sos/alarm`, `sos/received`: Zeynep yardım istiyor

- The alert first, over everything, then the page. "Geliyorum" answers and opens the page, "Ara" calls, "Acil çağrı 112" stays quiet.
- The page is **home itself**: Zeynep's panel is red and hangs down, the map shows where she is and how she got there (line of 4 in `sos` with a white edge of 2), the canopy shows with the same small signs who has seen it and who is coming. Several emergencies are several red panels.
- Sheet: title, the usual line, "Geliyorum" and "Ara" next to each other (56), then who is coming with minutes, then the emergency number with the coordinates to read out in tabular figures. After "Geliyorum" that button becomes "Yol tarifi". Pulled up: the track with times, and "SOS bitti" for admins, only when Zeynep is a child or an elder and never for a silent SOS.

### `sos/silent-start`, `sos/silent`, `sos/silent-people`, `sos/silent-alarm`

- **Start**: nothing red, nothing that can be read from a distance: a disc of 168 in ink. It explains the ticks before they are needed; they can be tried here without telling anybody.
- **Running** (`sos/silent`) looks exactly like the page of a shopping list, with the real components, in the person's language. The first three circles speak: one tick sent, two seen, three someone is coming. Nothing else on the page reacts, except that holding the title for 2 s ends the SOS after the phone's screen lock. Before that it names those left out who will see the position again from then on, each with a switch to turn it off: she may be ending it in the place where she is hiding. Back leads to home, which shows nothing. Started from the tile, the shortcut or the watch, no page opens at all.
- **Who gets it** (`sos/silent-people`): the row "Kime gider" is the same for everybody and shows **no value**, so that nobody can see from outside whether a choice was made. The phone asks for its screen lock before it opens; the page is black in the list of recent apps and closes when the app is left. At least one person or contact stays chosen. No other screen, no notification, no export, no "Koruma durumu" mentions it. It says that the contacts from outside the family get an SMS only when nobody chosen is reached or reacts.
- **The others** (`sos/silent-alarm`) read the instruction before the name: "Arama, mesaj atma". Only "Konumu göster" leads on. The page behind it is `sos/received` without "Ara", with the same instruction as its line, and with the faces of those who were told.

### `sos/siren`, `sos/siren-running`, `sos/siren-alarm`

- The faces on the arc choose who hears it: chosen ones in full colour with a tick, the others pale. The title follows: "Zeynep duysun", "Zeynep ve Can duysun", "Herkes duysun"; with nobody chosen "Kim duysun?" and the disc is pale. Who does not allow it cannot be chosen; tapping says why.
- The disc is `ink`, not red: a siren is a call, not an emergency. Hold 2 s.
- Reasons as chips (one chosen or none), or own words. Both are optional.
- Running: the disc is "Durdur" (one tap), the time and the message stand in the line. Below only those who need a word: who answered, who could not be reached with a text message and a call instead. After three rounds: "Yanıt yok" and the same two ways on.
- The alert has one answer, "Buradayım". Afterwards it offers to call back.

### `sos/crash`

Red panel, a ring of 200 (10 wide) that empties in 30 s, the number in 88 px. "İyiyim" first, because that is what most people will need, "Yardım çağır" in red below. The sound rises, the screen does not flash faster than the ring.

## f-safety

### `safety/question`, `safety/timer-due`: yellow panels

- **İyi misin?** Who asks and since when. Two answers of the same size. For inactivity there is no face: the umbrella mark of 112 stands in its place and the line says "Bugün hiç hareket görmedik".
- **Süre doldu**: the two minutes that are left as the largest thing on any screen (96 px), then who will be told, in words and faces. "15 dakika daha" sets the timer again.

## f-chat

### `chat/family`: one talk that everybody is in

- Bar with the name of the conversation as `heading` and the faces, hairline below. Bubbles start at 60, so their words stand on the 76 line. Radius 20, 10 above and below, 16 at the sides, at most 264 wide; 4 between bubbles of one person, 16 between people.
- Others: name and time once per turn above the bubbles, face of 32 next to the name. Own: `canopy` on the end side, one line below the last one with time and state in words ("Gönderiliyor", "Gönderildi", "İletildi", "4 kişi okudu"; in private "Okundu"). Words, no ticks: ticks have to be learnt.
- A voice message that was not heard yet has the yellow play button. Heard: `ink` outline. The waveform runs from the start side in every language except that the time counts the same.
- Quick replies are one row that runs off the edge; it disappears as soon as something is typed, and the microphone turns into "send".
- The list sticks to the newest message; scrolled up, a round button of 48 with the number of new ones appears 12 above the quick replies.
- **Left out**: names in colour, tails on bubbles, a background pattern, ticks, a second bar for calls.
