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
Umbrella down to 392, lit panel at the end as in the mark. Word mark (88 wide, a signature and not a headline), 20, the tagline as `display`, 28, "Başla", 12, one `caption` line with two links: "Başlayarak Kullanım Koşulları’nı kabul edersin. Verilerini nasıl koruduğumuzu Gizlilik Politikası anlatır." / "By starting you accept the Terms of Use. The Privacy Policy explains how we protect your data." Terms are accepted, a policy is read. Language at the start on the dark cloth, taken from the phone, opens a sheet with the seven names, each in its own language, applied at once. Nothing to swipe through, no feature list.

**Signed out from another device** (`family/signed-out`): the same page, with the reason as `title` in the place of the tagline, "Bu telefondaki oturum başka bir cihazdan kapatıldı" / "This phone was signed out from another device". Whoever starts here now may be somebody else, and only this page says what starting accepts. No SOS, because this phone no longer protects.

### `family/address`, `family/address-again`, `family/code`
- The keyboard is open from the start. A likely typing mistake is offered below the field as a link, 48 high, never corrected by itself.
- Signed in before and signed out: "Tekrar hoş geldin", no arrow, and **SOS** as a ring of 48 (1.5 in `sos`) where the arrow is not. It opens the hold button and works without signing in.
- Code: six boxes of 60 as one field, always from left to right. The line below says one thing at a time: "Yeni kod 0:42 sonra", then "Gelmedi mi? Spam klasörüne de bak. **Yeniden gönder**". Wrong: the boxes get the error outline and empty themselves, "Bu kod doğru değil, 3 hakkın kaldı" (`triesLeft`); expired or after the fifth wrong try, which the server answers alike: "Bu kod artık geçerli değil. **Yeni kod gönder**". The sixth digit sends, there is no button.

### `family/name`
"Ailen sana ne diyor?" / "What does your family call you?" The panel above is what the family will see and changes with every letter; before the first letter the face is empty. Tapping the face or the camera (30, on its lower edge) takes or picks a photo, entirely optional. First name only.

### `family/start`, `family/new`, `family/join`
- "Merhaba Ayşe", two ways: "Aile kur", "Davetim var". Skipped when a link opened the app: then the invitation follows directly.
- **New**: one field, "Ailenizin adı ne olsun?" / "What do you call your family?", empty with the hint "Bizimkiler". The empty rings next to me say what comes next: after "Aileyi kur" the invite page (`family/invite`).
- **Join**: six boxes for letters and digits, always from left to right, capitals by themselves; pasting the whole message is enough, the code is found in it. We read no QR code ourselves: "QR kodun varsa telefonunun kamerasıyla okut, davet kendiliğinden açılır." Not valid: "Bu davet artık geçerli değil. Yenisini iste.".

### `family/invited`, `family/invited-child`, `family/share`
- Before joining the server tells only who invites, to which family, as what, and the name prepared for me. So the umbrella (196 deep, faces 72) shows two: the one who invites, lit in the middle, and next to them **my place**, an empty ring of 1.5 with my name below. "Kabul et" joins with sharing off, my face falls into the ring and the family fills the canopy; only then comes the next page. Title "Ayşe seni çağırıyor" / "Ayşe invites you", line "Bizimkiler ailesine, aile büyüğü olarak". Below, in whole sentences, what the others will see, for everybody: the location by own choice, battery and last connection. *Elder* and *13–17 yaş* read there too what admins may do, and that every change is told to them. It has to fit without scrolling in Turkish at normal size, because it is read before joining; with larger text everything above the two buttons scrolls, the umbrella too.
- Sharing is the next page and a decision of its own: one row and one switch per person, below the name "Tam konum", "Yaklaşık konum" or "Kapalı"; tapping the row opens the three choices. **The button says what will happen**: "3 kişiyle paylaş", with nobody "Paylaşmadan devam et". Everything starts exact, for a caregiver everything starts off. Whoever closes the app on this page shares with nobody, because joining came first; the page comes back at the next start.

### `family/location-1`, `family/location-2`: the disclosure
Wording from `location-disclosure.md`. Title, then the main sentence as `heading` in weight 500, larger than everything after it. The three questions stand in `label` and `ink`, their answers run on in `body` and `inkSoft`, 12 apart, like a letter: no icons, no boxes, no picture, no step count. The two buttons stand next to each other, "Şimdi değil" as wide as it needs, so that the whole text fits on 360 x 800 without scrolling; larger text scrolls under them. Step 2 keeps the upper half still and only exchanges the lower one; the words to look for on Android's page stand on a yellow pill instead of in quotation marks, and for a screen reader the quotation marks stay.

### `family/permission-notifications`, `-battery`, `-sound`, `-sms`
- After the location come notifications, battery, sound, counted "1 / 3" at the end of the bar. Everything else waits as a row on `family/protected` and in "Koruma durumu": full-screen alerts, exact alarms, SMS once there are emergency contacts.
- One picture (200), the gain as the title, then the text, the button in words ("Bildirimlere izin ver", not "Tamam"), "Şimdi değil". The texts for battery, sound and SMS are binding (`PLAY.md` 5.2 to 5.4).
- **Sound** is a decision and no gain, so it has no picture: the text ends with "kimin siren çalabileceğini sen seçersin", and the three answers follow at once. "Şimdi değil" keeps the answer and leaves the volume as it is.

### `family/protected`
"Şemsiyen açık" / "Your umbrella is open". Everybody who is there hangs in the umbrella. What is missing stands as one row with its button, at most two, never as a warning; the rest is under "Koruma durumu". Then the umbrella goes up and home appears below it.

## f-family, people and settings

Two kinds of rows, everywhere in this part: things and people start at 76 behind a disc of 44, settings at 60 behind an icon of 24. No arrows, a row is something to tap anyway. No section titles, 24 of air between groups. A value stands at the end only when it answers something ("Seni 4 kişi görüyor", "2 ayar eksik").

### `family/menu`, `family/menu-without-health`
- The title is the family, "Bizimkiler", with the faces at the end; the whole head opens `family/people`. The word "Menü" already stands in the tab.
- Three groups: what we share (Konum paylaşımı, Yerler, Takvim, Listeler, Akış), what protects me (Koruma durumu, Güvenlik, İlaçlar, Sağlık kartı), the rest (Ayarlar, Fambrella Plus, Yardım). In a build without health or without the plan the rows are missing and nothing takes their place.
- Güvenlik holds hareketsizlik, kaza algılama, who may sound a siren here, whom the silent SOS reaches, and "SOS’u dene".
- In several families: a small arrow behind the name opens the list of families.
- **Left out**: search, a grid of icons, a card about the plan, an own profile on top (it is the first row of Ayarlar).

### `family/people`, `family/invite-who`, `family/invite-who-minor`, `family/invite`
- **People**: role below the name, nothing for an ordinary adult. Somebody invited is a ring with the letter, "Davet 31 saat daha geçerli"; tapping opens the invitation again, where the three dots withdraw it. The dots of the page: name of the family, leave, for the founder hand over and delete.
- **Who**: the question of the invited page seen from the other side, "Kimi çağırıyorsun?" The name is optional. Each role says in one line what it means; "owner" and "admin" are not among them. **13–17 yaş** adds, right above the button and not ticked, "Annesi, babası veya vasisiyim."; its circle stands at the end so that it cannot be taken for a fifth role, and the button waits for it.
- **Invite**: "Selin için yer hazır" / "A place is ready for Selin". One way each for somebody next to me (code of 174 on a white card of 216, dark on white also in the dark theme), on the phone (six characters, `display`, in two groups of three) and far away (the button, Android's own share sheet with the link). An address by e-mail is one of the targets there, not a field here.

### `family/person`: Nermin, seen by an admin
- Line below the name: role and relation in one, "Aile büyüğü, annen". Photo, name, relation and colour are changed by tapping the head.
- What is shown follows the table in FEATURES 21. For an adult only the number and what lies behind the dots remains. At the end stands the sentence that makes it fair: "Değiştirdiklerini Nermin de öğrenir".
- Behind the dots: Yetkisi, Bildir, Özel mesajları engelle, Aileden çıkar.

### `family/settings`, `family/devices`, `family/notifications`
- **Settings**: myself first (name, photo, number, address, signing out and deleting are on that page), then four rows, then two. Language and appearance open a sheet with choices and apply at once.
- **Devices**: the new sign-in stands on top as the one lit thing until somebody says "Bendim". "Çıkış yaptır" acts at once, without a second question: whoever did not sign in is in a hurry. Tapping any other device: "Ana cihaz yap", "Çıkış yaptır".
- **Notifications**: the question is the title, and the line below says what never can be switched off, so that nobody looks for it.

### `family/plan`
One thing is sold, so the page shows one thing: a month instead of two days. Closed with an X, never opened by itself, never shown to anybody of 13 to 17 and never next to an alert. The two prices come from Google Play with its own currency; those in the picture are made up. Below the button what the store demands, renewal and how to cancel, and what stays free. As long as nothing can be bought the button is off and reads "Yakında", and the prices are missing. With Plus: "Fambrella Plus açık, 14 Mart’ta yenilenir" and "Aboneliği yönet".

### `family/delete`
What goes, in five short lines with the last one being what matters, and what stays. "SİL" has to be typed. The founder of a family with others first chooses what happens to it, on the same page: "Ailenin kurucusu sensin" with "Birine devret" and "Aileyi de sil". With Plus one line more: the subscription has to be cancelled at Google Play.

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

### `map/everybody`: where is everyone

The first thing one sees every day: nobody is lit, the map shows the family, the sheet the same people as a list.

- **Rows of 60**: face 44, the two lines from `map/home-lines` in small, title as `body`, line as `caption`. So "Mehmet işte" / "4 saattir", for other places "Zeynep" / "Spor salonu, 40 dakikadır". Battery only at 15 % or less, in `warn`. No arrow, no number at the end, no title above the list; I am not in it, I know where I am. Order as in the canopy. Since before today: "Dünden beri" / "Since yesterday".
- The sheet stands at 288, so that four rows and a half show. Tapping a row, a face in the canopy or a marker lights the person.
- **Whoever is close together shares one marker** (`FbMarkerGroup`): markers whose tips are less than 48 apart become one white pill of 44 with faces of 38 every 33, ring 3, one tip in the middle, me last, at most three faces, then "+2". Tapping zooms in until they part. Two people at one address never part: there a tap on a face lights it.
- Places are not drawn at this scale. From zoom 14 on they are small white discs of 28 with an icon of 16, and only where nobody stands.
- The camera fits everybody with 64 below the canopy and 24 above the sheet, never closer than zoom 15. Somebody more than 300 km away does not pull it out: the face waits without a tip at the edge of the map, in the right direction; tapping flies there.
- What another feature has to say about the whole family (a trip that is running, no connection) is the first row of the sheet, 56 high, one at most.
- If the map cannot load, the sheet goes to its full height and the list carries the screen. For a screen reader the list is the map.

### `map/hidden`, `map/hidden-by-me`, `map/approximate`: when I do not see the place

The sheet is as high as what it has to say. "Yol tarifi" is missing; the other four actions stand from margin to margin. With three or fewer the first column stays and the distance stays that of five.

- **They switched it off**: face pale with the sign, "Konum kapalı", no marker and no last position, the map shows the others. Nothing about why or since when, and **nothing about an SOS**: a loud one opens the place, a silent one may leave the reader out, so no sentence here could be true for everybody. What was shared earlier that day stays in the history, but the sheet does not show it unasked.
- **I switched it off**: "Konumun ona kapalı", the way back is the one filled button, "Yeniden paylaş" / "Share again", below it what happens then: "İkiniz de birbirinizi yeniden görürsünüz". It returns to the last mode without a question. If the other one has also switched off, this line says "Zeynep de konumunu kapattı". Switched off for a while: the title line ends with the time, "Konumun ona kapalı, bitiş 19:00".
- **Approximate**: a circle with the radius the server sends (`radiusM`), filled with `sun` 20 %, line of 3. The face (48 in a ring of 4) sits **on top of the rim and has no tip**, so that nobody takes the middle for the place. The line says "Bu dairenin içinde · Pil %80" / "Inside this circle · Battery 80%"; without a map, in lists and widgets, it stays "Yaklaşık konum".

### `map/protection-off`, `map/protection-off-me`

- **Somebody else**: face pale with a pause sign, "Koruma kapalı, 2 saattir". The pale marker stands where the phone was last heard. Only what gets through is offered: "Ara" and "Mesaj" next to each other as buttons, and one sentence says it: "Siren ve “Nasılsın?” şu an ona ulaşmaz. SOS’u yine çalışır." The day ends with "Koruma kapatıldı".
- **On this phone the umbrella is rolled up**: of the canopy only its edge is left, tips at 52, five arches 12 deep, no faces. Sheet: "Koruma kapalı" / "Ailen sana ulaşamaz, SOS yine çalışır", the button "Korumayı aç", then the list. I am not on the map, because nobody sees me there. Switching on lets the canopy down again with the soft spring. The sheet cannot be pushed down below the button.

### `map/sharing`: who sees me, whom do I see

- **The title is the answer and the master switch at once**: "Seni 4 kişi görüyor", the switch at its end, below it "Sen de onları görüyorsun". Whoever sees me stands right below. After 24 come those who do not, with the reason in their own row.
- The row opens `map/sharing-person`. The switch turns on at once; turning off opens the same page with "Kapalı" chosen, because it hides the other one too. The master switch does the same for everybody ("Konumunu herkese kapat").
- The last line belongs here, not in a manual: "SOS’ta hepsi yerini görür, kapalı olanlar da".
- **Left out**: a second column for "they see you", section titles, a map.

| State | tr | en |
|---|---|---|
| nobody | Seni kimse görmüyor / Sen de kimseyi görmüyorsun | Nobody sees you / And you see nobody |
| one | Seni 1 kişi görüyor / Sen de onu görüyorsun | 1 person sees you / And you see them |
| several | Seni 4 kişi görüyor / Sen de onları görüyorsun | 4 people see you / And you see them |
| row, exact | Tam konum | Exact location |
| row, approximate, for a while | Yaklaşık, akşama kadar · Yaklaşık, bitiş 17:40 | Approximate, until tonight · Approximate, until 17:40 |
| row, off by me | Kapalı · Kapalı, bitiş 17:40 | Off · Off, until 17:40 |
| row, off by them | Konumunu kapattı | Switched off their location |

### `map/sharing-person`, `map/sharing-child`: how should Nermin see me

- **The map above shows what the other one will see**, and changes with the choice (200 ms): my marker, my circle, or nobody and the streets pale (60 % `ground` over them). The words below only have to name it.
- Title as a question with the name in front, three choices (radio 24 at 20, words at 60, 12 above and below) with what they mean: "Nerede olduğunu görür", "Aşağı yukarı nerede olduğunu görür", "İkiniz de birbirinizi görmezsiniz". Then how long: Süresiz, 1 saat, Akşama kadar, Saat seç, 4 saat; afterwards the earlier setting returns.
- **The button says the decision**: "Tam konum paylaş", "Akşama kadar yaklaşık paylaş", "1 saat kapat", "Kapat". Until something was changed it is pale.
- When a child chooses approximate or off for an admin, the faces of all admins (32) and "Yöneticilere haber verilir" / "The admins will be told" stand right above the button. No warning colour, no question why.

### `map/history`, `map/history-empty`: a day

- Opened from "Bugün" in the person sheet. Map above, list below, the same time rows, newest first. Title: "Mehmet dün 2 yerdeydi" / "Mehmet was at 2 places"; for one place of ours "Mehmet dün hep evdeydi"; for earlier days without "dün", the chosen day says it.
- **One stay is lit**, in the list and on the map. Tapping another one moves the light and the camera (350 ms); tapping a move shows its line whole. At the start the longest stay outside home is lit.
- The line is `ink`, 4 wide, with an edge of 2 in `card`. **Where nothing is known there is no line**: it ends in an open ring (14, line 3) and begins again at another one, and the list says "Kayıt yok" with its length. The reason stays unsaid, because it may be that sharing was off.
- The phone can tell walking from riding, but not a bus from a ferry: "Yürüyerek 1,2 km", "Araçla 6,9 km", and if it does not know, only "2,1 km".
- **Days**: free plan "Bugün", "Dün" and then in quiet words "Plus ile 30 gün", which opens the plan; a build without the plan ends after "Dün". With Plus the days follow as "Pzt 28".
- Nothing kept: the picture `history` (176), "Bu günden kayıt yok", "Telefon kapalıydı ya da konum paylaşılmıyordu." Both reasons, always both. Days and map stay where they are.
- **Maps without a canopy**, here and for places and trips: the arrow is a white disc of 48, 20 from the edge and 36 from the top, and the map fades into `ground` under the clock (84 %, full for the first 14, gone at 48), because a street name may stand there. It is the only gradient in the app.

### `map/alone`: the first evening

Three panels, mine lit in the middle, an **empty ring** left and right: the same places that are kept in the first minutes. Tapping a ring invites. "Şemsiyenin altında yer var" / "There is room under the umbrella", one sentence, one button "Aileden birini davet et". It is simply the empty state of the list and goes away with the first person. No badge, no reminder, no second try anywhere else. Whoever is invited but not here yet has the name below the ring and the letter in it.

## f-places

**A person is a disc, a place is a ring.** That holds everywhere: the ring is 44 in a list, 36 as the goal of a trip, 152 when one is chosen for the first time, and on the map it has its real radius, with the people who are there standing inside it. The ring is `ink` 1.5 and what lies inside gets brighter (white 60 %, dark theme `ink` 9 %); it is never coloured. Yellow is only the pin, the lit marker or the chosen goal. In lists the ring is `inkSoft` 50 %, so that the faces win.

Maps here have no canopy: the fade under the clock and the floating buttons are those of `map/history`.

### `places/list`: who is where, without a map
- Ring 44 at 20, name at 76, whoever is there now as faces of 36 at the end (larger than the usual 28, because they are the answer here). Nobody there: nothing. Rows of 64, hairline from 76.
- Order: home, school, work, then by name. Faces only of people who share exactly with me; the others are missing without a word.
- Only owner, admins and adults see the plus and the pencil.
- **Left out**: a map on top, addresses, bells, "nobody here", the last arrival.

### `places/list-empty`: the first place, and every further one
- The plus opens the same page, so there is one way to learn. Four rings of 152 (margin to margin, 16 apart, 72 below the line), sign 32, word `heading`.
- Tapping a ring: it flies onto the map and becomes the radius, its sign becomes the pin (350 ms, reduced motion: fade).
- "Başka", or a kind the family already has, first asks "Adı ne?" (What is it called?) with the keyboard open.
- Somebody who may not edit places reads "Henüz yer yok" (No places yet) and "Yetişkinler ekleyebilir" (Adults can add them), without rings.

### `places/pick`: where is it
- **Question and answer**: "Okul nerede?" and the button "Burası". No address search, because that would need an outside service. No second step: after "Burası" the page of the place opens, where one chooses whose arrival one wants to hear about.
- The pin (56, like a lit marker, with the sign instead of a face) stands still, its tip is the point. It starts at one's own position, so home takes two taps. While the map moves it is lifted by 8 and the ring is at 50 %; it lands with the soft spring and a light tick. Tapping the map glides that point under the pin.
- Slider: 100, 150, 200, 250, 300, 400, 500, 750, 1000 m, evenly by ratio (150 lies at 18 %), one tick each. The ring keeps its real size and the map zooms by itself so that its radius stays between 60 and 110. Pinching changes the zoom, never the radius. The line says what the circle means and changes along: "150 m çevresi okul sayılır".
- "Buradayım" (48 high, 16 above the sheet, ending at 20) glides to one's own face and is gone while the pin stands there. It also works when the map cannot load: "Harita yüklenemedi, “Buradayım” yine çalışır" (The map did not load, “I’m here” still works).
- The pencil of a place opens the same page: the title is then the name and can be changed in place, a bin stands at the top end and asks before it deletes ("Bu yerin haberleri de biter" / The alerts of this place end too).

### `places/place`: who is there, and what do I want to hear
- Sheet on the map (handle, can be drawn up), the ring in the middle of what is left. Line: "Zeynep burada", "Zeynep ve Can burada", "4 kişi burada", "Şu an kimse yok" (Nobody is there right now); then the sign stands in the ring.
- **The grid is one sentence**: "Haber ver … gelince … ayrılınca". Two columns of ticks, 56 and 68 wide, words and circles end on the same line. Every tick counts at once, there is no button. Everybody except me, in the order of the family.
- Whoever cannot be followed stays in the list, pale, with the reason instead of ticks: "Yaklaşık konum" or "Konum kapalı". A wish made earlier is kept and comes back with the exact position.
- The last line belongs to the person who reads it, `body` in `inkSoft`: "Mehmet gelişini ve ayrılışını haber alıyor", only one of both: "Mehmet gelişini haber alıyor" / "Mehmet ayrılışını haber alıyor", three or more: "3 kişi …". Tapping shows who hears what and leads to the sharing screen, because that is where it can be changed. Nobody: no line.
- "Yola çık" (dense) starts a trip to this place.
- **Left out**: recent arrivals. Who is there stands on top, since when stands with the person, and the past is in Akış.

### `places/trip-start`: three taps
- Own panel at home, "Yola çık", "Yola çık": the place of the last trip at this hour is lit already and the last followers are chosen (the first time the close contacts). Without a follower the button is pale.
- The goal is the lit ring. The place where I am is not offered, "Haritadan seç" is `places/pick` without the slider.
- The chip at the end of the lit row is the arrival. "18:55 gibi" is our estimate; tapping opens the wheels, and a time somebody has set stands without "gibi" and is the one that counts for being late.
- Faces of 52 from margin to margin as in `safety/timer-start`. The heading asks what it is really about, "Seni kim görsün?", and the line below them is the whole privacy of a trip: "Varana kadar, sonra kendiliğinden biter" / "Until you arrive, then it ends by itself". Never "takip et" (`PLAY.md` 6.7).

### `places/trip-mine`: who sees me
- The way so far is a line (3, `ink`, casing 7 in `card`), the rest is dotted (3 every 8) and straight: we know the direction, not the route, and do not pretend otherwise.
- "Yolculuğu bitir" is quiet on purpose, arriving ends the trip by itself: "Vardın" / "Nermin ve Mehmet haber aldı" (You have arrived / Nermin and Mehmet were told).
- Late by 15 minutes: the yellow panel of `safety/question`, "İyi misin?" / "18:55 gibi bekleniyordun" (You were expected around 18:55).

### `places/trip-follow`, `places/trip-late`: when will she be there
- The title is the answer. The two forms of `map/home-lines` apply: a sentence only with our own words (evde, okulda, işte), otherwise "Zeynep yolda" and the place opens the line.
- "1 dk önce" is the age of the position and always there; the numbers are as old as that.
- No answer for 10 minutes: one filled button, "Ara". "Siren" only for whoever may, otherwise "Ara" is as wide as the sheet. "Konuştum, iyi" ends the question for everybody and says in Akış who said so; the trip goes on. The last line says who comes next, so nobody has to guess whether others know.
- Numbers are honest: distance to 100 m below 1 km, one decimal to 3 km, then whole km; minutes in steps of 5, "Birkaç dakika" (A few minutes) below 5; clock times in steps of 5 minutes and always with "gibi". A new number appears only when it has changed by a whole step.

| Followers see | Title, tr / en | Line, tr / en |
|---|---|---|
| on the way, our word | Zeynep 18:25 gibi evde / Zeynep home around 18:25 | 900 m kaldı · 1 dk önce / 900 m to go · 1 min ago |
| on the way, other place | Ayşe yolda / Ayşe is on the way | Kuzguncuk, 18:55 gibi · 6 km kaldı / Kuzguncuk, around 18:55 · 6 km to go |
| later than first said | Zeynep 18:35 gibi evde / Zeynep home around 18:35 | 10 dk gecikecek · 900 m kaldı / 10 min later · 900 m to go |
| 15 min late, asked | Zeynep gecikti / Zeynep is late | İyi olup olmadığını sorduk · Konum 2 dk önce / We asked if all is well · Position 2 min ago |
| no answer for 10 min | Zeynep yanıt vermiyor / Zeynep is not answering | 25 dk gecikti · Konum 2 dk önce / 25 min late · Position 2 min ago |
| answered | Zeynep iyi / Zeynep is fine | 18:48 yanıt verdi · 900 m kaldı / Answered at 18:48 · 900 m to go |
| phone silent | Zeynep | Ulaşılamıyor, 12 dakikadır · evden 900 m / Unreachable, for 12 min · 900 m from home |
| arrived | Zeynep evde / Zeynep is at home | Yolculuk bitti, 18:27 / Trip over, 18:27 |
| ended by her | Zeynep yolculuğu bitirdi / Zeynep ended the trip | 18:20, evden 900 m / 18:20, 900 m from home |
| closed after 3 h | Zeynep | Yolculuk 21:25 olunca kapandı, varış görülmedi / The trip closed at 21:25, no arrival seen |

### `places/trip-banner`: a trip of somebody else at home
- Below the canopy at 12 from the edges, 56 high, radius 20, `card` with the soft shadow, face 36, `label`, arrow. One line, the same words as the title of the trip.
- Not shown when that person is lit: then the sheet has this title and line instead of "Zeynep yolda". The line of the way is drawn on home only then.
- Two trips and more: "2 kişi yolda" with the faces. No answer: the banner says so and stands above every other one except an SOS. One's own trip: "Yoldasın, 18:55 gibi" (You are on the way, around 18:55).
- **Left out**: colour, progress bar, a second line.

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

### `chat/list`: who wrote
- Everybody in the family has a row from the first day, so there is no "new message" button and no search. Rows of 68 from 76: name, last line as `caption`, time at the end. The family talk stands first, its face is the umbrella (`canopy` disc, glyph in `sun`). The others by their last message, then those without one.
- Unread: name in `label`, last line in `ink`, a dot of 11 in `rain` below the time. No number: how many is not what one wants to know.
- Own last words begin with "Sen: ". A muted talk has the crossed-out bell instead of the dot.

### `chat/direct`: one other person
- Same bubbles, but nobody has to be named: they start at 20, and the time stands below, on both sides alike. Below the name stands where the person is, in the words of the map ("Okulda, 5 saattir"), nothing if the location is off. The phone calls.
- States in words, last own message only: "Gönderiliyor", "İletildi", "Okundu". **Without internet** the line is `ink` with a clock, "İnternet gelince gider"; after 24 hours "Gitmedi. **Yeniden dene**". No red.
- As soon as something is typed, the quick replies go and the microphone becomes the arrow.
- Blocked by me: instead of the field one line "Kemal engelli" and "Engeli kaldır" (dense). For the other one, as after somebody left: "Bu konuşmaya artık yazılamıyor."

### `chat/record`: while the finger is down
The talk fades to 32 %, the microphone grows to 84 and is **the one lit thing**. Time as `heading`, the waveform of the real voice next to it, below it "Vazgeçmek için kaydır" with an arrow to the start side. Let go: sent. Slide up to the lock (a white disc of 44, 12 above): hands free, the lock becomes a stop, "Gönder" and "Sil" appear. At 1:50 the time turns to `warn`, at 2:00 it sends itself. Too short (below 1 s): "Konuşurken basılı tut". Playing: 1x, 1.5x, 2x by tapping the length.

### `chat/first`
The empty talk: picture `chat` (176), "Hepimiz buradayız" / "We are all here", the quick replies ready to tap. Somebody of 13 to 17 also reads, once and only here: "Aile dışından kimseye adresini ya da fotoğrafını gönderme. Rahatsız eden mesaja basılı tut, bize bildir."

### `chat/message`, `chat/report`, `chat/report-danger`, `chat/block`
- Holding a message opens a sheet that repeats it, then "Kopyala" and "Bildir"; for an own one "Kopyala" and "Herkesten sil".
- **Report**, the same sheet for a message, a photo ("Bu fotoğrafta ne var?") and a person ("Ne oldu?"): nothing is chosen beforehand, and the button is off until something is. The promise stands on top: "Bize gelir, ailede kimse öğrenmez." With "Başka bir şey" a field "Kısaca anlat" opens, and the button waits for it. Afterwards a short message, "Teşekkürler, bakacağız", and nothing else in the app shows that there was a report.
- **"Biri tehlikede"** first leads to a sheet that says "Bunu hemen kimse okumaz" / "Nobody reads this right away". The one red button calls the emergency number of the country, "Yine de bildir" goes on.
- **Block** says what stays: "Özelden ikiniz de yazamazsınız. SOS, siren ve konum olduğu gibi kalır." No red, it can be undone at any time.
- Every sheet that asks something has its question as `title` (26/32), not as `heading`: the same words, the same place as on a page.
