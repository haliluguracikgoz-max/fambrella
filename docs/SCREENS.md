# Screens

The reference pictures are in `C:\src\fb-build\design\png\<slice>\<screen>[-dark|-ar|-big|-en].png` (360 x 800), the contact sheets in `C:\src\fb-build\design\sheets`. They are photographed from `design/`: `node design/shoot.mjs map/home`. This page says what a picture cannot show. Sizes are logical pixels, colours and type roles those of `docs/DESIGN.md`.

## The hand

What all screens share. If a screen of yours breaks one of these, it is probably the screen.

1. **Two lines carry everything**: the margin at 20 and a second line at **76** (20 + 44 + 12). A time (44 wide, tabular) or a face of 44 stands on the first, the words on the second. Rows with an icon use 60 (20 + 24 + 16). There is no third line.
2. **One lit thing.** Yellow says "this is now": the selected panel at home, the current entry in Bugün, the message not heard yet, the tile with news in the big-button mode. Nothing is lit on emergency screens. If nothing is now, nothing is yellow.
3. **The title says it.** Where it can, the title is the answer ("Zeynep okulda", "2 saniye basılı tut") and not the name of the screen.
4. **Lists breathe instead of being ruled.** Entries with a time have no lines between them, only space (10 above and below). Rows that lead somewhere or switch something have a hairline that starts where the words start.
5. **Buttons**: 56 high at the lower edge of a screen or sheet, `dense` (40, touch 48) inside a list. One filled button per screen.
   **One of several** is always a radio of 24 at the start with the words at 60, never a tick at the end. Where a face stands at the start, the same radio stands at the end of every row. Several of several are ticks or faces.
6. **Edges**: icons at the end of a bar stop with their ink at the margin, so their 48 px box lies 4 px from the edge of the screen.
7. **People are faces, not words.** Who is concerned stands as small faces at the end of a row (28, overlapping by a quarter), without a list of names. The ring of 1.5 between them is drawn around the face and not cut out of it, so a single face and one in a group are equally large and the last one ends on the margin.
8. **Large text** (above 1.15): five round actions become rows of three; what stood at the end of a big tile goes below its word; times stay on one line. **Whatever has to be answered stays in sight**: the panel at home opens as far as the end of its filled buttons and the map gives way, down to 120 below the canopy ("Aileden birini davet et", "İyiyim" and "Yardım lazım"); only for "İyi misin?" further, down to 96. Where title, line and button are higher than what is left, the button stands directly below the title, and the line and the round actions follow it and scroll. A strip over the map puts its button below its words as soon as the words need the whole line. **Columns with a word above them** ("Gelince", "Ayrılınca") become two answers below the name, each circle with its word behind it. Seven days in a row become two rows of four and three, whose letters grow like the rest.
9. **An arrow** (16, `inkSoft`) stands only behind a line that otherwise reads as a mere statement: "Bugün", "Son 7 günde hepsi alındı", "Siren çalmayabilir". Things, people and settings have none, a row is something to tap anyway.
10. **What something is stands above it**, small: "Alerji" over "Arı sokması". A label below its value reads as a second value.
11. **Yes and no of the same weight** stand side by side, the quiet "no" at the start (1 : 1.4, 8 apart); with large text below each other, "yes" on top.
12. **Every page has one title of 26**, and there is one empty page for the whole app: the picture 148 high, the words, one way on. Where no title stands above ("Akış", "Bu hafta nasıldık?" before the first mood, the family chat, a day without records, "Sayaç kapandı", something that is gone, an error), the words are the title. Where the page has its name above ("Listeler", "Yerler"), they are a `heading` below the picture. A thin icon instead of the picture is only for an error and for what is gone.

## Long words, long names, large families

Tried with German at 130 %, with "Maximilian-Alexander" and "Büyükanneannem Nermin", and with twelve people. The pictures end in `-de`, `-long`, `-long-big`, `-many`, the sheet is `group-8`. **Words are never cut and never broken. Something else gives way**, in this order: the picture, the place at the end of the line, the size of a title, the height of the page.

**Words**
- **Tab bar**: the place of SOS is 56 wide, the other four share the rest. Their words have one size, all four the same: `caption`, growing with the text until the longest fills its place less 2, never below 11. "Nachrichten" is 73 wide at 13, a fifth of the bar is 70.
- **A row**: what stands at its end (a value, faces) goes below the words, at their start, as soon as both do not fit into one line (`Wrap`, `spaceBetween`, 12 apart, 2 below). Switches, ticks and arrows stay where they are.
- **Titles** wrap. If a single word is wider than the line, the title gets smaller until it fits (`TextPainter.minIntrinsicWidth`), instead of breaking the word.
- **Buttons** grow to a second line. Two side by side are equally wide and have 10 at their sides instead of 20.
- **Chips and days** run off the edge in one row. The chosen one stands in the middle, as far as the ends of the row allow, so that one sees there is more on both sides.
- **A picture gives way**: 200 at most, and none at all below 112. The umbrella of the welcome page ends at 336 instead of 392 above 1.15. Only then the words scroll, while the buttons stay; when something is hidden behind them the page fades over the last 24.
- **Big buttons**: every tile is as high as its words need, the rest is shared equally. "Yardım iste" stays on the screen, whatever happens above it.
- **A number stays with its word**: a no-break space (U+00A0) in dates and durations ("30 Aralık", "30. Dezember", "36 dk"). **A telephone number is one word** as well: it moves to the next line as a whole, and if it is wider than the line it gets smaller. Nobody dials half of it.
- **A bubble** is as wide as its longest line (`TextWidthBasis.longestLine`), not as wide as it may be.

**Names**
- In titles, rows and sentences a name is always whole and wraps, "Büyükanneannem Nermin seni nasıl görsün?"
- **In the canopy** and wherever a name stands below a face: the whole name if it fits (panel less 8), otherwise its first word, "Maximilian". Dots only if that does not fit either ("Büyükann…"), or if two people would then be called the same. So a name always begins with the letter in its face.
- Above a bubble the name gets dots, never the time.

**Many people**
- **The last circle counts the others**, "+7" in `ink` on `#DEE3ED` (dark `#33405C`), as large as the faces next to it. It stands for at least two people, because one face needs no more room than "+1". Tapping it opens the whole list. Four or fewer circles on the map would hide the map, so there it is three; at the end of a row five; above the SOS button and in every other arc nine, which then move closer together.
- **During an SOS** whoever answers and was behind the "+3" takes the place of a face that is still pale. An answer is never hidden.
- **Faces to choose from**: up to six from margin to margin, more run off the edge, 12 apart, the chosen ones first.
- **The canopy** does not get smaller panels. It turns, the order never changes, and whoever is in an emergency is turned to the middle.

## Arabic

One page of every kind is drawn (`-ar`, sheet `group-9`): home, a person, the family chat, a day, SOS, the big buttons, the settings, the health card on the locked phone.

- **Everything turns around**: the order in the canopy, bars, rows, tabs, chips, bubbles, sliders, the arrow back and the swipe to the day before. Which icons turn with it is written in `FbIcons`.
- **What does not**: the map and all that lies on it; the ring around SOS and every clock, they run clockwise everywhere; the word SOS and the word mark; and **the voice bar**, with play at the left, the wave running to the right and the length at the right, because sound runs the same way in every language.
- **What people have written** keeps the direction of its own first letter: "1 kapsül, tok karnına" on an Arabic phone, and an Arabic name on a Turkish one (`FbFormat.isolate`, or `TextDirection` by the first strong letter for a whole line). Otherwise the number of a dose jumps to the other end.
- **The names of the days** above a grid (moods, a week of doses, a month) are the shortest ones of the language: "خ ج س ح ن ث ر", because the Arabic short names are whole words.
- **Digits are western**: 112, times, telephone numbers and codes look the same on every phone of a family.
- **A small icon behind a title** (pencil, arrow of the families) stands behind the name in the direction of the page, so at its left, also when the name itself is written in Latin letters. The icon is a letter of a font and would otherwise join the Latin word and jump in front of it (U+200F before it).
- **What is dialled, typed or read out to somebody stands from left to right in itself** (`FbFormat.isolate`): numbers, codes, e-mail addresses, coordinates and the **blood group**. Without it "A Rh+" turns into "+A Rh" on the health card.
- **Sentences without a verb** fit everybody: "محمد في مكانين أمس", "نرمين على علم بكل تغيير تجريه", "من كبار العائلة" instead of "أحد كبار العائلة".
- **Short units in lists** as CLDR has them, "29 د", "8 س 34 د". The words written out are for screen readers.
- **IBM Plex Sans Arabic also stands outside the app**, on the health card, the full-screen alerts and the widgets. Otherwise Android takes its own Arabic, which looks like another product.

## f-family, the first minutes

One umbrella leads through all of it (`FbUmbrella`: three panels of 120, arch 22 deep, ribs that lean in by 0.55; the same drawing as the canopy, hanging lower). It opens on the welcome screen, holds your own panel as soon as you have a name, fills with the family, and in the end goes up and is the canopy of home. Between two steps it moves with 350 ms, faces come in with the soft spring, with reduced motion it fades. Titles sit where the thumb is, the button is always in the same place, 32 from the lower edge. Every page has a way back except the first, the last and the two about the position, whose text needs the room (the gesture works there too). **Nothing is asked twice, and nothing is claimed that is not so yet**: see `family/protected` and `map/alone`.

### `family/welcome`
Umbrella down to 392, lit panel at the end as in the mark. Word mark (88 wide, a signature and not a headline), 20, the tagline as `display`, 8, one line what it costs ("7 gün ücretsiz, sonra yıllık abonelik"), 28, "Başla", 12, one `caption` line with two links: "Başlayarak Kullanım Koşulları’nı kabul edersin. Verilerini nasıl koruduğumuzu Gizlilik Politikası anlatır." / "By starting you accept the Terms of Use. The Privacy Policy explains how we protect your data." Terms are accepted, a policy is read. Language at the start on the dark cloth, taken from the phone, opens a sheet with the seven names, each in its own language, applied at once. Nothing to swipe through, no feature list. At 130 % the umbrella hangs down to 256, at 200 % to 132: the tagline is `title` then, words and terms scroll, "Başla" stays.

**Signed out from another device** (`family/signed-out`): the same page, with the reason as `title` in the place of the tagline, "Bu telefondaki oturum başka bir cihazdan kapatıldı" / "This phone was signed out from another device". Whoever starts here now may be somebody else, and only this page says what starting accepts. No SOS, because this phone no longer protects.

### `family/address`, `family/address-again`, `family/code`
- The keyboard is open from the start. A likely typing mistake is offered below the field as a link, 48 high, never corrected by itself.
- Signed in before and signed out: "Tekrar hoş geldin", no arrow, and **SOS** as a ring of 48 (1.5 in `sos`) where the arrow is not. It opens the hold button and works without signing in.
- Code: six boxes of 60 as one field, always from left to right. The line below says one thing at a time: "Yeni kod 0:42 sonra", then "Gelmedi mi? Spam klasörüne de bak. **Tekrar gönder**". Wrong: the boxes get the error outline and empty themselves, "Bu kod doğru değil, 3 hakkın kaldı" (`triesLeft`); expired or after the fifth wrong try, which the server answers alike: "Bu kod artık geçerli değil. **Yeni kod gönder**". The sixth digit sends, there is no button.
  - On a day on which too many codes were asked for (`newcomersFrom`), the title says "Hesabın varsa kod e-postanda", and below the line stands: "Yeniysen 14:30 itibarıyla tekrar dene. Bugün çok fazla kod istendi, şu an yeni hesap açamıyoruz." It says so to everybody, because the page may not say who has an account.

### `family/name`
"Ailen sana ne diyor?" / "What does your family call you?" The panel above is what the family will see and changes with every letter; before the first letter the face is empty. Tapping the face or the camera (30, on its lower edge) takes or picks a photo, entirely optional. First name only.

### `family/start`, `family/new`, `family/join`
- "Merhaba Ayşe", two ways: "Aile kur", "Davetim var". Skipped when a link opened the app: then the invitation follows directly.
- **New**: one field, "Ailenizin adı ne olsun?" / "What do you call your family?", empty with the hint "Bizimkiler". The empty rings next to me say what comes next: after "Aileyi kur" the invite page (`family/invite`). 8 below the field one `caption` in `inkSoft`, for whoever is in no family yet: "18 yaşından küçüksen bir yetişkinden davet iste." / "Under 18? Ask an adult to invite you." It stands here and not on `family/start`: there the second button says it already. If the server refuses (`family/new-refused`), its sentence takes the place of this one in `sosText`, and the button becomes "Davetim var", because the same button again leads nowhere.
- **Join**: six boxes for letters and digits, always from left to right, capitals by themselves; pasting the whole message is enough, the code is found in it. We read no QR code ourselves: "QR kodun varsa telefonunun kamerasıyla okut, davet kendiliğinden açılır." Not valid: "Bu davet artık geçerli değil. Yenisini iste.".

### `family/invited`, `family/invited-child`, `family/share`
- Before joining the server tells only who invites, to which family, as what, and the name prepared for me. So the umbrella (196 deep, faces 72) shows two: the one who invites, lit in the middle, and next to them **my place**, an empty ring of 1.5 with my name below. "Kabul et" joins with sharing off, my face falls into the ring and the family fills the canopy; only then comes the next page. Title "Ayşe seni davet ediyor" / "Ayşe invites you", line "Bizimkiler ailesine, aile büyüğü olarak". Below, in whole sentences, what the others will see, for everybody: the location by own choice, battery and last connection. *Elder* and *13–17 yaş* read there too what admins may do, and that every change is told to them. It has to fit without scrolling in Turkish at normal size, because it is read before joining; with larger text everything above the two buttons scrolls, the umbrella too.
- Sharing is the next page and a decision of its own: one row and one switch per person, below the name "Tam konum", "Yaklaşık konum" or "Kapalı"; tapping the row opens the three choices. **The button says what will happen**: "3 kişiyle paylaş", with nobody "Paylaşmadan devam et". Everything starts exact, for a caregiver everything starts off. Whoever closes the app on this page shares with nobody, because joining came first; the page comes back at the next start.

### `family/location-1`, `family/location-2`: the disclosure
Wording from `location-disclosure.md`. Title, then the main sentence as `heading` in weight 500, larger than everything after it. The three questions stand in `label` and `ink`, their answers run on in `body` and `inkSoft`, 12 apart, like a letter: no icons, no boxes, no picture, no step count. The two buttons stand next to each other, "Şimdi değil" as wide as it needs, so that the whole text fits on 360 x 800 without scrolling; larger text scrolls under them. Step 2 keeps the upper half still and only exchanges the lower one; the words to look for on Android's page stand on a yellow pill instead of in quotation marks, and for a screen reader the quotation marks stay.

### `family/permission-notifications`, `-battery`, `-sound`, `-sms`
- After the location come notifications, battery, sound, counted "1 / 3" at the end of the bar. Everything else waits as a row on `family/protected` and in "Koruma durumu": full-screen alerts, exact alarms, SMS once there are emergency contacts.
- One picture (200), the gain as the title, then the text, the button in words ("Bildirimlere izin ver", not "Tamam"), "Şimdi değil". The texts for battery, sound and SMS are binding (`PLAY.md` 5.2 to 5.4).
- **Sound** is a decision and no gain, so it has no picture: the text ends with "kimin siren çalabileceğini sen seçersin", and the three answers follow at once. "Şimdi değil" keeps the answer and leaves the volume as it is.

### `family/protected`
"Şemsiyen açık" / "Your umbrella is open". Everybody who is there hangs in the umbrella. Then it goes up and home appears below it.
- **A row with a button** (at most two, never as a warning) stands only for what was not asked yet, or for a yes that did not get through: "Yalnızca uygulama açıkken çalışır". The rest is under "Koruma durumu".
- **Whoever said "Şimdi değil" a minute ago is not asked again.** The line says what that means instead, one thing, the weightiest, as its second sentence: "SOS ve siren bu telefonda çalışıyor. Ailen nerede olduğunu göremez." No row, no button. "Şimdi değil" only to the second step of the position: "Ailen yerini yalnızca uygulama açıkken görür." / "Your family sees where you are only while the app is open."
- **Nobody else has joined yet** (`family/protected-alone`): "SOS çalışıyor" would be a claim, because nobody would hear it. The line then is "Aileden biri katılınca SOS’un ona ulaşır." / "As soon as somebody joins, your SOS reaches them." The two places beside me are those of home a second later: an empty ring, or the ring with the letter and the name of whoever is invited. After "Şimdi değil" the second sentence follows here as well.

## f-family, people and settings

Two kinds of rows, everywhere in this part: things and people start at 76 behind a disc of 44, settings at 60 behind an icon of 24. No section titles, 24 of air between groups. A value stands at the end only when it answers something ("Seni 4 kişi görüyor", "2 ayar eksik").

### `family/menu`, `family/menu-without-health`
- The title is the family, "Bizimkiler", with the faces at the end; the whole head opens `family/people`. The word "Menü" already stands in the tab.
- Three groups: what we share (Konum paylaşımı, Yerler, Takvim, Listeler, Akış), what protects me (Koruma durumu, Güvenlik, İlaçlar, Sağlık kartı), the rest (Ayarlar, Yardım). In a build without health the rows are missing and nothing takes their place.
- Güvenlik holds hareketsizlik, kaza algılama, who may sound a siren here, whom the silent SOS reaches, and "SOS’u dene".
- In several families: a small arrow behind the name opens the list of families.
- **Left out**: search, a grid of icons, a card about the subscription (its row is in Ayarlar), "Aile üyeleri" (the head opens it), a timer and trips (they start on one's own panel at home; the timer has a second door as the last row of Güvenlik), an own profile on top (it is the first row of Ayarlar).

### `family/people`, `family/invite-who`, `family/invite-who-minor`, `family/invite`
- **People**: role below the name, nothing for an ordinary adult. Somebody invited is a ring with the letter, "Davet 31 saat daha geçerli"; tapping opens the invitation again, where the three dots withdraw it. The dots of the page: name of the family, leave, for the founder hand over and delete.
- **Who**: the question of the invited page seen from the other side, "Kimi davet ediyorsun?" The name is optional. Each role says in one line what it means; "owner" and "admin" are not among them. **13–17 yaş** adds, right above the button and not ticked, "Annesi, babası veya vasisiyim."; its circle stands at the end so that it cannot be taken for a fifth role, and the button waits for it. Below the question, once and nowhere else, what it costs: "Herkesin kendi hesabı olur, her hesap için yılda bir ödeme yapılır. İlk 7 gün ücretsiz." / "Everyone has their own account, and each one is paid for once a year. The first 7 days are free." It is true for the subscription and for the single year.
- **Invite**: "Selin için yer hazır" / "A place is ready for Selin". **In the first minutes** "Devam et" stands quiet below "Daveti gönder"; once the share sheet was open the two change their weight, not their places: the next step is the filled one. One way each for somebody next to me (code of 174 on a white card of 216, dark on white also in the dark theme), on the phone (six characters, `display`, in two groups of three) and far away (the button, Android's own share sheet with the link). An address by e-mail is one of the targets there, not a field here.
- **Joined** (`family/invite-joined`): the page is often still open when the other phone reads the code. The umbrella comes down to 392 with the new face in the lit panel and two others beside it, "Selin aileye katıldı" / "Selin joined the family" as `display`, below it "Artık 7 kişisiniz." / "You are 7 now.", one button. It is the same page as "Şemsiyen açık": the moment for which somebody has installed the app does not look emptier than a permission.

### `family/person`: Nermin, seen by an admin
- The face (60) stands next to the name; below the name role and relation, "Aile büyüğü · Büyükanne". The relation is one word for the whole family, so it is never "your mother", and it stands as it was written. Tapping this head opens `family/person-appear`.
- What is shown follows the table in FEATURES 21. For an adult only the number and what lies behind the dots remains. At the end stands the sentence that makes it fair: "Bir şey değiştirirsen Nermin haber alır". Order of the second group: Koruma durumu, Güvenlik, İlaçlar, Sağlık kartı; the big buttons stand alone below it.
- Somebody who has left in the meantime: "Bu kişi artık Fambrella ailende değil" / "This person is no longer in your family on Fambrella", without a second line. The general sentence with "Silinmiş" is for things, never for people.
- Behind the dots: Yetkisi (the rows of `family/invite-who` as a sheet, only the roles that are possible for this person), Bildir, Özel mesajları engelle, Aileden çıkar.

### `family/person-appear`, `family/person-first`, `family/contacts`, `family/contact`: behind the rows of a person

- **Everything that is set for somebody else is a sheet with "Kaydet"**, because each change is told to that person: three taps are one message, not three.
- **Appear**: the two words the family uses, name and relation (hint "Ailedeki yeri, örneğin Büyükanne" / "Place in the family, for example Grandma"), and the eight colours, discs of 32 from margin to margin, the chosen one with a ring of 2 at a distance of 3, 48 high to touch. The face in the title shows it at once. No photo: only the person can set that, on `family/me`.
- **First** (close contacts, also behind the faces and the "+" of `safety/person` and `safety/mine`): the disc of the tick shows a number instead, 1, 2, 3 in the order of the taps. Taking somebody away lets the others move up. The faces on the page and the "+" stand 12 apart, and 8 when that keeps the "+" from standing alone in a second line (five faces on 360). **There is no dragging**: one gesture does both, also with a trembling hand and with TalkBack, which reads "Mehmet, 2.".
- **A close contact whose app is off** (`family/person-contact-off`, `family/person-contacts-off`, `family/person-first-off`) is not told, and nobody may believe otherwise. On the page of the person the row shows only the faces of those who hear of it, and below its title in `warn` who does not: "Mehmet: Fambrella telefonunda kapalı". Where nobody was chosen and the app of the owner is off, the face is that of the adult who stands in at an alarm; the sheet ticks the owner and not the one who stands in, because saving it would let that person see the medicines. If nobody of them is left, a second line says what happens instead, in `inkSoft` because it is the good news: "Bu yüzden ailedeki diğer herkes haber alır" / "So everybody else in the family is told". With nobody left in the family either it says "Şu an kimse haber almaz", and that stays `warn`. In the sheet the face is pale with the pause sign, the reason below the name in `inkSoft`, and the number is kept, for the day the app is on again, but its disc is `plus` with `ink` instead of green. The same sentence takes the place of the last line. No button and no "choose somebody else": the row opens the sheet, and the sheet is the choice.
- **Contacts**: the page has the face of the person it is about, the line says what these people are for. Below the name relation and number. Whoever is not in the family has no colour: the disc is `plus` with the letter in `ink`, the same on `sos/silent-people`. They stand in the order in which they were added; holding a row moves it, the first three stand on the health card. Nobody yet: picture `sos`, because they hear of it only then (`invite` would say that we write to them), "Ailenden olmayan biri de bilsin" / "Let somebody outside the family know too", the same button.
- **Contact**: name, number, relation, in this order; the number is typed as one is used to and shown in the international form afterwards. The sentence below it is the only thing that is not obvious: we do not write to them before an SOS does. An existing one has "Kaydet" and, red below it, "Listeden çıkar".

### `family/settings`, `family/devices`, `family/notifications`
- **Settings**: myself first, then four rows, then two. Whoever has no family yet has no menu either and finds "Yardım" here, as the first of the last two.
- **Devices**: the new sign-in stands on top as the one lit thing until somebody says "Bendim". "Çıkış yaptır" acts at once, without a second question: whoever did not sign in is in a hurry. Tapping any other device: "Ana cihaz yap", "Çıkış yaptır".
- **Notifications**: the question is the title, and the line below says what never can be switched off, so that nobody looks for it.

### `family/me`, `family/language`, `family/appearance`
- **My own page** shows what my family sees: name with a pencil (20, `inkSoft`), the face (60) with a small camera (24, white, at its lower end), the address I sign in with, which cannot be changed. The pencil asks "Ailen sana ne diyor?", the camera opens "Fotoğraf çek", "Galeriden seç", "Fotoğrafı kaldır". Without a number: "Telefon numaranı ekle" / "Ailen seni arayabilsin".
- **Signing out** says what stops here ("SOS, siren, konum ve hatırlatmalar bu telefonda durur.") and what is lost, if something has not been sent yet. Deleting the account is not here but with my data: one is for a phone, the other for ever.
- **Language and appearance** are sheets with one radio per answer. It applies at once and the sheet closes. Every language stands there in its own words, always in the same order.

### `family/privacy`, `family/about`, `family/help`
- **"Verilerin senin"** is meant literally: above what I agreed to and when, below what I can take with me or delete. "Sağlık bilgilerin" opens `health/consent-given`, the same text again with "İzni geri al", which asks once, because everything is deleted. A build without health does not have the row.
- "Hesabımı sil" is an ordinary row: it opens `family/delete` and deletes nothing by itself. Red begins where something really goes.
- **About** has the umbrella where other pages have a face. The two legal texts stand only in "Gizlilik ve verilerim", one thing has one place.
- **Help**: two ways, the common questions on our website and an e-mail. Without a mail app the address is copied and the toast says so. The last line has the emergency number of the country.

### `licence/trial`, `licence/ended`, `licence/simple`: one page, three forms

Seven days free with everything, then one yearly subscription for one account (`briefs/licence.md`). **The umbrella says the state before the words do**: open, with my face in the lit panel, while everything is on; rolled up, only its edge below the clock, when it is over. After the purchase it comes down again with the soft spring: "Şemsiyen açık", "30 Aralık 2027 günü yenilenir", "Devam et". No illustration, no list of advantages, nothing crossed out, no days counted down, nothing yellow or red about money.

- **All sentences in the seven languages** are in `design/lib/licence-words.mjs`, with places for date, price, address and name. A date never meets a Turkish ending: "son gün 5 Ocak", "5 Ocak günü bitti".
- **What is sold stands together and looks the same in every form**: "Yıllık abonelik" and the price as `heading` on one line, below it for whom ("ayse@example.com için, bütün cihazlarında"), the one filled button "Abone ol", then what the store demands. The price is what the store says, in its currency and form; the one in the pictures is only a picture. Nothing is chosen, because there is one thing.
- **Two things people would only find out afterwards are said before**: "Ailendeki herkesin kendi aboneliği olur", because in most families one pays for all; and during the free days "Bugün ödersin ve yılın bugün başlar", because who subscribes early does not get the remaining free days on top. Whoever is in no hurry should not be.
- **What works without paying is said wherever something is sold**, before anybody taps, because Google asks for it: "Ödeme olmazsa yalnızca SOS ve ailenin alarmları çalışır." Below the title during the free days and in the last days of a single year, below the tile with the big buttons; the ended page has its two points. With `LICENCE_ALARMS=closed`: "Ödeme olmazsa Fambrella çalışmaz, SOS da çalışmaz."
- **Trial**: canopy 260 high, face 72, X at its end. The title is the answer, "Ücretsiz, son gün 5 Ocak". It opens from the row in Ayarlar or from one of the two messages, never by itself. While the app is tried out the free days last for weeks (`LICENCE_OPEN_UNTIL`), and only the date is another one. Whoever was locked out before that sees the umbrella come down again: "Şemsiyen açık", "Ücretsiz, son gün 22 Şubat".
- **Ended**: here the app begins, so there is no X. Below the title why, and what it takes: "Ücretsiz günlerin 29 Aralık günü bitti. Yeniden açmak için yıllık abonelik gerekir." The gear leads to what stays open (Dil, Gizlilik ve verilerim with my data and deleting, Yardım, after a subscription Aboneliği yönet, because Google may still be trying to collect, Aileden ayrıl, Bu telefondan çıkış yap), the ring at the end is **SOS**, as on the sign-in page, and opens the hold button. Two points say what stopped and what still works. With `LICENCE_ALARMS=closed` the ring is the phone with the number and the second point reads "SOS çalışmaz. Acil durumda 112 numarasını ara".
- **Big buttons**: what is, one sentence, one tile with the price as its second line, and "Yardım iste" where it always is. Below the tile what the store demands, and Koşullar and Gizlilik as `body`. From 160 % on the sentence stands below the tile, so that the thing, the price and the button are seen without swiping.
- **13 to 17** (`licence/child`, `child-ended`, `child-simple`): the same three forms, but what is sold is **the single year**, bought once at the same price, because at Google a parent can approve that and no subscription. Only words change: "1 yıl", "Satın al", "Kendiliğinden yenilenmez.", and one friendly sentence, "Annen, baban veya vasin onaylayabilir ya da ödeyebilir." It stands in the small print and asks for nothing. Nothing here says "abonelik". The year is added at the end, so during free or paid days it says "Elindeki günlerin üstüne eklenir." instead of "Bugün ödersin ve yılın bugün başlar." Two links instead of three, there is nothing to restore.
- **Waiting for a parent** (`licence/child-waits`, `child-waits-trial`): "Onay bekleniyor", what happens by itself then, and who can do it: "Bunu annen, baban veya vasin yapabilir." The store does not say whether money or a yes is missing, therefore the sentence claims neither. The quiet button is "Tekrar iste" and leads back to the offer. For everybody but a child it stays "Ödemen bekleniyor".
- **A single year that is paid** (`licence/child-active`): "Yılın ödendi" / "5 Ocak 2028 günü biter, yenilenmez", the address, no row to manage anything. In Ayarlar the row is called "Ödeme", its value "Ödendi, son gün 5 Ocak 2028". The two messages before its end: "Ödendi, son gün …", on the last day "Bugün ödenen yılın son günü", with the action "Nasıl devam edilir?"; from the first of them on the page has the offer below, as during the free days. In its last 3 days, from the first message about the end on, the lower part of `licence/child` stands on the same page, so that the next year can be bought before this one ends; while a parent has to agree, "Onay bekleniyor" with its sentence and "Tekrar iste" stand in its place.
- **At 200 %** thing, price and button stay at the lower edge, the small print scrolls with the page. The canopy is 148 then.
- **Links** in one line: Geri yükle, Koşullar, Gizlilik (`caption` 600, 48 high, equal spaces).
- **While it loads** a bar of 56 x 16 stands where the price will be and the button is pale. No store or no connection: "Fiyat şu an alınamıyor" instead of the price, the button reads "Tekrar dene". Closing the store's own sheet is no error, nothing is said.
- **`licence/pending`, `licence/pending-trial`**: a slow payment. "Ödemen bekleniyor", what will happen by itself, afterwards also the two points; no price. One quiet button at the lower edge, "Google Play’de başka türlü öde" (named, because no other shop may be meant), because nobody tells us when somebody gives up paying in cash, and without it they would look at this page for days. During the free days the umbrella stays open and the page keeps its X.
- **`licence/paid`**: paid, and our server has not heard of it yet: the same page with "Ödemen alındı", "Fambrella birazdan ya da internet gelince kendiliğinden açılır." and the quiet button "Tekrar dene".
- **No Google Play on the phone**: a sentence in the place of thing, price and button: "Bu telefonda Google Play yok. Başka bir telefonda aynı e-postayla abone olursan burada da geçerli olur." Nothing to restore and a store that does not answer are toasts.
- **`licence/other-account`**: the store account pays for another e-mail. A sheet names the two ways, sign in with that one or change the account in the store. As soon as there is the single year, `licence/other-account-once`: the second way is "1 yıl için bir kez öde", because whoever sees this sheet mostly pays for somebody of the family; the sentence above has the price and says that it does not renew. "Google Play’i aç" goes.
- **`licence/active`**: opened from Ayarlar, an ordinary page: "Aboneliğin açık", when it renews and for how much, the address, "Aboneliği yönet" with "Google Play’de değiştirir ya da iptal edersin" below it (opens the store). Not renewed: "30 Aralık 2027 günü biter, yenilenmez".
- **The row in Ayarlar** is the first of the last three, `creditCard`, with the state as its value: "Ücretsiz, son gün 5 Ocak", later "30 Aralık 2027 günü yenilenir".
- **Before one starts** (`family/welcome`): one line below the title, "7 gün ücretsiz, sonra yıllık abonelik". Nobody should learn it after typing an address.
- **The two messages** (`outside/licence-soon` at 10:00 two days before, `outside/licence-last` on the last day): the date in the title, then what stops and that SOS keeps working, one action "Aboneliğe bak". Quiet channel, no sound, never while an alarm runs, not repeated.
- **Somebody else whose app is off** (`map/app-off`): the pale face with the pause sign, no marker (an old position would look like a new one), "Fambrella telefonunda kapalı, 2 gündür" / "Fambrella is off on their phone". On the own phone it is "bu telefonda", at somebody else it is never that, because one would read it about the phone in one's hand. "Ara" and "SMS" from this phone, as messages of ours do not arrive. One sentence says what stopped and what still works. No word about money, to nobody. The same line stands in the list of everybody and on the page of who is protected; told once, with the face.
- **Widgets** (`outside/widgets-off`): the cloth stays, the family is gone from it, "Fambrella kapalı / Ailen seni göremez", the pill "Yeniden aç". The round one of "İyiyim" is grey, umbrella as an outline and "Kapalı". Somebody else whose app is off keeps the panel, with the pale face and the pause sign. In a narrow panel "Telefon kapalı", "Koruma kapalı" and "Fambrella kapalı" are all one word, "Kapalı" / "Off" / "Aus": the sign on the face says what is off. SOS stays red as long as it works, otherwise it is the phone with 112. What still runs when the licence ends (an SOS, a question, a timer) stays on the widget until it is over, only then it says "kapalı".
- **Watch** (`outside/watch-off`, three pages: opened, scrolled down, tile): "Fambrella kapalı", first the SOS, then "Telefonda aç", below it "Ailen seni göremez". The tile has the outlined umbrella with "Kapalı" in place of the title, the complication the same two. No "İyiyim", no family, no battery. A long title takes two lines of 15/19 and moves the pills down by 4.

### `family/handover`, `family/delete`
- **Handover**: the founder of a family with others comes here first (409 of `DELETE /me`), one page per family. The question is "Bizimkiler kime devredilsin?" / "Who should take over Bizimkiler?", the answer a face. Only adults with an account stand here, admins first and chosen beforehand: nobody of 13 to 17, no caregiver, nobody who is still invited. "Aileyi de sil" asks once more and says that everybody is told and an SOS no longer reaches anybody there. The dots on `family/people` open the same page without the sentence about the account and without the red words.
- **Nobody can take over**: then it is no question. "Aileyi devralacak yetişkin yok" / "There is no adult to take over", below it "Önce bir yetişkini davet et ya da aileyi de sil." / "Invite an adult first, or delete the family as well.", the button "Birini davet et" and red below it "Aileyi de sil".
- **Delete**: what goes, in four short lines with the last one being what matters, and what stays. "SİL" has to be typed, small letters and "SIL" count too. With a subscription one line more (`family/delete-paid`): "Aboneliğini Google Play’den ayrıca iptal et" / "Cancel your subscription at Google Play yourself", with a link. Afterwards the welcome page.

## f-map

### `map/home`: where is this person, since when, and what can I do

Canopy, map, sheet at its middle height (0.5), tab bar.

- **Canopy.** The lower edge of every panel is an **arch**: concave, the tips point down, exactly the lit panel of the logo. Depth `clamp(panel width x 0.17, 12, 18)`; the seam ends at clock + 8 + 48 + 6 + name line + 5 + depth; the lit panel hangs 8 lower with the same arch. Tips are softened by a round line join of 2.5. Panels are 80 wide when there are more than four, so that half a panel at the edge says "there is more".
- **Order**: the others as the family ordered them, me last, then "Davet et".
- **The umbrella turns**: the lit panel always comes to the middle of the screen (350 ms), above its person on the map, whose marker stands on the same axis. So the yellow never lies under the white clock, also for the first and the last person; beyond the ends hangs plain cloth. With nobody lit the first panel starts at the edge.
- **Nobody lit** means everybody: the map shows the family. You get there by tapping the lit panel again, the x in the sheet, or Android's back. There is no button on the map at rest; "centre again" (48, white, 20 from the edge, 12 above the sheet) appears only after the map was moved by hand.
- **Sheet**: title and one line (see below), 20, five round actions from margin to margin, 24, "Bugün" with an arrow to the whole day, then stays and moves, newest first, in rows of 48, because each one leads to its moment of the day. Stays in `ink`, moves in `inkSoft` with their duration at the end. The first stay of the day is called "Gece".
- **Moves**: the camera follows the lit person with 350 ms, the point lands in the middle of the free part of the map, not in the middle of the screen. Only the list scrolls; title and actions stay.
- **Left out**: battery icon, "live" badge, address, speed, buttons on the map, a card around the list.

### `map/me`: my own panel
- The only sentence that says "you": "Evdesin", "Okuldasın", "İştesin", "Yoldasın" (You are at home, at school, at work, on the way), everywhere else "Buradasın" / "You are here" with the place in the line. My battery stands in my status bar; the line says who sees me instead: "5 saattir · Seni 4 kişi görüyor", or "Seni kimse görmüyor".
- Four actions from margin to margin, all of them about me: "Yola çık" (`path`), "İyiyim" (`check`), "Sayaç" (`timer`), "Paylaşım" (`eye`). "İyiyim" answers with the toast "Ailene haber verildi", the others lead to `places/trip-start`, `safety/timer-start` and `map/sharing`. With large letters two by two. While a trip runs its card stands here (`places/trip-mine`). Asking everybody is not one of them, see `map/everybody`.

### `map/home-named`, `map/home-lines`: the two lines about a person

A name never meets a suffix or a verb form that has to agree with it, nor a "de/da", which would have to follow its vowels ("O da …" when the name stands above). So there are exactly two titles:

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
- **The last row asks all of them** (`map/everybody-up`, the sheet pulled up): "Herkese “Nasılsın?” diye sor" / "Ask everyone how they are", `handWaving` 24 in the middle of the place of the face, words at 76, 60 high, only with at least two others. A tap asks at once and opens the page with one row per person, where it can be taken back. It stands here and not on my own panel, because what is about everybody belongs where everybody is, and because a row has the room to say what the tap sends to every phone.
- **Whoever is close together shares one marker** (`FbMarkerGroup`): markers whose tips are less than 48 apart become one white pill of 44 with faces of 38 every 33, ring 3, one tip in the middle, me last, at most three faces, then "+2". Tapping zooms in until they part. Two people at one address never part: there a tap on a face lights it.
- Places are not drawn at this scale. From zoom 14 on they are small white discs of 28 with an icon of 16, and only where nobody stands. Never a ring with their real size on home, also not around the lit person: that belongs to the page of the place.
- The camera fits everybody with 64 below the canopy and 24 above the sheet, never closer than zoom 15. Somebody more than 300 km away does not pull it out: the face waits without a tip at the edge of the map, in the right direction; tapping flies there.
- What another feature has to say about the family (a trip, a question without an answer, no connection) is a banner below the canopy in the form of `places/trip-banner`: one line, 56 high. One at most; only the red one of somebody who needs help may stand above another.
- If the map cannot load, the sheet goes to its full height and the list carries the screen. For a screen reader the list is the map.

### `map/hidden`, `map/hidden-by-me`, `map/approximate`: when I do not see the place

The sheet is as high as what it has to say. "Yol tarifi" is missing; the other four actions stand from margin to margin. With three or fewer the first column stays and the distance stays that of five.

- **They switched it off**: face pale with the sign, "Konum kapalı", no marker and no last position, the map shows the others. Nothing about why or since when, and **nothing about an SOS**: a loud one opens the place, a silent one may leave the reader out, so no sentence here could be true for everybody. What was shared earlier that day stays in the history, but the sheet does not show it unasked.
- **I switched it off**: "Konumun ona kapalı", the way back is the one filled button, "Yeniden paylaş" / "Share again", below it what happens then: "İkiniz de birbirinizi yeniden görürsünüz". It returns to the last mode without a question. If the other one has also switched off, this line says "O da konumunu kapattı" (the title above names the person). Switched off for a while: the title line ends with the time, "Konumun ona kapalı, bitiş 19:00".
- **Approximate**: a circle with the radius the server sends (`radiusM`), filled with `sun` 20 %, line of 3. The face (48 in a ring of 4) sits **on top of the rim and has no tip**, so that nobody takes the middle for the place. The line says "Bu dairenin içinde · Pil %80" / "Inside this circle · Battery 80%"; without a map, in lists and widgets, it stays "Yaklaşık konum".

### `map/protection-off`, `map/protection-off-me`

- **Somebody else**: face pale with a pause sign, "Koruma kapalı, 2 saattir". The pale marker stands where the phone was last heard. Only what gets through is offered: "Ara" and "Mesaj" next to each other as buttons, and one sentence says it: "Siren ve “Nasılsın?” şu an ona ulaşmaz. SOS’u yine çalışır." The day ends with "Koruma kapatıldı".
- **On this phone the umbrella is rolled up**: of the canopy only its edge is left, tips at 52, five arches 12 deep, no faces. Sheet: "Koruma kapalı" / "Ailen sana ulaşamaz, SOS yine çalışır", the button "Korumayı aç", then the list. I am not on the map, because nobody sees me there. Switching on lets the canopy down again with the soft spring. The sheet cannot be pushed down below the button.

### `map/sharing`: who sees me, whom do I see

- **The title is the answer and the master switch at once**: "Seni 4 kişi görüyor", the switch at its end, below it "Sen de onları görüyorsun". Whoever sees me stands right below. After 24 come those who do not, with the reason in their own row.
- The row opens `map/sharing-person`. The switch turns on at once; turning off opens the same page with "Kapalı" chosen, because it hides the other one too. The master switch does the same for everybody ("Konumunu herkese kapat").
- **The title never says more than is true.** If the location does not go out (no permission, location off on the phone, protection off), it says "Şu an seni kimse görmüyor"; the switches stay as they were chosen, and the note below the title has only the reason and the way out: "Konum izni kapalı", "Konuma izin ver".
- The last line belongs here, not in a manual: "SOS’ta hepsi yerini görür, kapalı olanlar da; sessiz SOS’ta yalnızca onun için seçtiklerin".
- **Left out**: a second column for "they see you", section titles, a map.

| State | tr | en |
|---|---|---|
| nobody | Seni kimse görmüyor / Sen de kimseyi görmüyorsun | Nobody sees you / And you see nobody |
| one | Seni 1 kişi görüyor / Sen de onu görüyorsun | 1 person sees you / And you see them |
| several | Seni 4 kişi görüyor / Sen de onları görüyorsun | 4 people see you / And you see them |
| the phone gives no location | Şu an seni kimse görmüyor / Sen onları görüyorsun | Nobody sees you right now / You see them |
| row, exact | Tam konum | Precise location |
| row, approximate, for a while | Yaklaşık, akşama kadar · Yaklaşık, bitiş 17:40 | Approximate, until tonight · Approximate, until 17:40 |
| row, off by me | Kapalı · Kapalı, bitiş 17:40 | Off · Off, until 17:40 |
| row, off by them | Konumunu kapattı | Switched off their location |

### `map/sharing-person`, `map/sharing-child`: how should Nermin see me

- **The map above shows what the other one will see**, and changes with the choice (200 ms): my marker, my circle, or nobody and the streets pale (60 % `ground` over them). The words below only have to name it.
- Title as a question with the name in front, three choices (radio 24 at 20, words at 60, 12 above and below) with what they mean: "Nerede olduğunu görür", "Aşağı yukarı nerede olduğunu görür", "İkiniz de birbirinizi görmezsiniz". Then how long: Süresiz, 1 saat, Akşama kadar, Saat seç, 4 saat; afterwards the earlier setting returns. When there is nothing to return to ("Tam konum" chosen where it was exact already), the row is not there at all: chips that do not react look broken.
- **The button says the decision**: "Tam konum paylaş", "Akşama kadar yaklaşık paylaş", "1 saat kapat", "Kapat". Until something was changed it is pale.
- When a child chooses approximate or off for an admin, the faces of all admins (32) and "Yöneticilere haber verilir" / "The admins will be told" stand right above the button. No warning colour, no question why.

### `map/history`, `map/history-empty`: a day

- Opened from "Bugün" in the person sheet. Map above, list below, the same time rows, newest first. Title: "Mehmet dün 2 yerdeydi" / "Mehmet was at 2 places"; for one place of ours "Mehmet dün hep evdeydi"; for earlier days without "dün", the chosen day says it.
- **One stay is lit**, in the list and on the map. Tapping another one moves the light and the camera (350 ms); tapping a move shows its line whole. At the start the longest stay outside home is lit.
- The line is `ink`, 4 wide, with an edge of 2 in `card`. **Where nothing is known there is no line**: it ends in an open ring (14, line 3) and begins again at another one, and the list says "Kayıt yok" with its length. The reason stays unsaid, because it may be that sharing was off.
- The phone can tell walking from riding, but not a bus from a ferry: "Yürüyerek 1,2 km", "Araçla 6,9 km", and if it does not know, only "2,1 km".
- **Days**: "Bugün", "Dün", then "Pzt 28" and so on, thirty days for everybody. The row runs off the edge.
- Nothing kept: the picture `history`, "Bu günden kayıt yok", "Telefon kapalıydı ya da konum paylaşılmıyordu." Both reasons, always both. Days and map stay where they are.
- **Maps without a canopy**, here and for places and trips: the arrow is a white disc of 48, 20 from the edge and 36 from the top, and the map fades into `ground` under the clock (84 %, full for the first 14, gone at 48), because a street name may stand there. It is the only gradient in the app. In the dark theme everything that floats on a map (arrow, pencil, "centre again", "Buradayım") is `line` instead of `card`, one step lighter than the land; the sheet stays `card`. Pulled up as far as it goes, the sheet ends 8 below the arrow and never behind it.
- **Only what can be pulled has a handle.** A panel that is as high as its content (`map/sharing-person`, choosing a place, a trip) has none; its title stands where it would stand anyway. On the yellow of `trips/home-mine-late` the handle is `onSun` at 32 %, as quiet as on a white sheet; the cross stays full.
- **© OpenStreetMap** stands on every map, as the licence asks: 12 / 18 `inkSoft` on a pill of `ground` 84 %, the words at 20, the pill 8 above the sheet and moving with it, above the streets and below every face. The same letters in every language, always at the start edge, because "centre again" has the other one. A tap opens the copyright page.

### `map/alone`: the first evening

Three panels, mine lit in the middle, an **empty ring** left and right: the same places that are kept in the first minutes. Tapping a ring invites. "Şemsiyenin altında yer var" / "There is room under the umbrella", one sentence, one button "Aileden birini davet et". It is simply the empty state of the list and goes away with the first person. No badge, no reminder, no second try anywhere else. Whoever is invited but not here yet has the name below the ring and the letter in it.

**Somebody is invited** (`map/alone-invited`): the panel does not ask for what was done a minute ago. It says for whom the place is kept, in the words of the invitation: "Mehmet için yer hazır", with several "Mehmet ve Nermin için yer hazır" / "Places are ready for Mehmet and Nermin", without a name "Davet hazır", "Davetler hazır". The line is "Katılınca burada birbirinizi görürsünüz." / "Once they join, you see each other here." The button is "Daveti aç" / "Open the invitation" (code, link, and a new one if it is over), with several "Davetleri aç" / "Open the invitations", which opens the family. An empty ring still invites the next one, a ring with a letter opens its invitation.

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
- The pencil of a place opens the same page: the title is then the name and can be changed in place (a pencil of 20 in `inkSoft` 8 behind the name says so, gone while one writes), a bin stands at the top end and asks before it deletes ("Bu yerin haberleri de biter" / The alerts of this place end too).

### `places/place`: who is there, and what do I want to hear
- Sheet on the map (handle, can be drawn up), the ring in the middle of what is left. Line: "Zeynep burada", "Zeynep ve Can burada", "4 kişi burada", "Şu an kimse yok" (Nobody is there right now); then the sign stands in the ring.
- **The grid is one sentence**: "Haber ver … gelince … ayrılınca". Two columns of ticks, 56 and 68 wide, words and circles end on the same line. Every tick counts at once, there is no button. Everybody except me, in the order of the family.
- Whoever cannot be followed stays in the list, pale, with the reason instead of ticks: "Yaklaşık konum" or "Konum kapalı". A wish made earlier is kept and comes back with the exact position.
- The last line belongs to the person who reads it, `body` in `inkSoft`: "Mehmet gelişini ve ayrılışını haber alıyor", only one of both: "Mehmet gelişini haber alıyor" / "Mehmet ayrılışını haber alıyor", three or more: "3 kişi …". Tapping shows who hears what and leads to the sharing screen, because that is where it can be changed. Nobody: no line. When some hear both and others only one: "3 kişi gelişini veya ayrılışını haber alıyor".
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
- **Late by 15 minutes** (`places/trip-mine-late`): the upper part of the sheet turns yellow from edge to edge and ends in the arch of `safety/question` (16 deep). It carries only "İyi misin?" / "18:55 gibi bekleniyordun" (You were expected around 18:55). The two answers of 56 stand below it on the sheet, never on the yellow: a red button glares there, and in the dark the light one disappears. Then who sees me, and "Yolculuğu bitir" becomes a text button, because now there are two answers that matter more. At home my own sheet looks the same.
- **Arrived**: the map says the same as the title. My face stands lit at the goal, in the place of its ring, the line of the way ends there, nothing is dotted. That needs no further position. The same for whoever follows. A trip that was ended or closed on the way: the face without yellow where it ended.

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
| phone silent (marker pale) | Zeynep | Ulaşılamıyor, 12 dakikadır · evden 900 m / Unreachable, for 12 min · 900 m from home |
| arrived | Zeynep evde / Zeynep is at home | Yolculuk bitti, 18:27 / Trip over, 18:27 |
| ended by her | Zeynep yolculuğu bitirdi / Zeynep ended the trip | 18:20, evden 900 m / 18:20, 900 m from home |
| closed after 3 h | Zeynep | Yolculuk kapandı, varış görülmedi: 21:25 / Trip closed, no arrival seen: 21:25 |

### `places/trip-banner`: a trip of somebody else at home
- Below the canopy at 12 from the edges, 56 high, radius 20, `card` with the soft shadow, face 36, `label`, arrow. One line, the same words as the title of the trip.
- Not shown when that person is lit: then the sheet has this title and line instead of "Zeynep yolda". The line of the way is drawn on home only then.
- Two trips and more: "2 kişi yolda" with the faces. No answer: the banner says so and stands above every other one except an SOS. One's own trip: "Yoldasın, 18:55 gibi" (You are on the way, around 18:55).
- **Left out**: colour, progress bar, a second line.

## f-daily

### `daily/today`, `daily/today-busy`, `daily/today-answered`: what needs me now, and what comes next

- The date is the title. One list in the order of the day: doses, appointments, then after 12 more pixels the tasks without a time, their circle on the first line where the others have their time. After 32: "Keyfin nasıl?" / "How’s your mood?" with five faces of 48 from margin to margin ("Nasılsın?" is the question of the family and must not sound the same). Below it, and below the answer, a text button "Bu hafta nasıldık?", as soon as somebody in the family has chosen a face in these seven days.
- **Exactly one entry is lit**: the time in a yellow pill (radius 12, 4 above and below, 7 at the sides, `label`), its title grows to `heading`, and it opens its action. Lit is what needs an answer now: a question, a running trip or timer (above the list, without a time), a dose that is due, otherwise the next entry within the hour. After "Aldım" the entry turns quiet, the light moves on.
- **Only the lit entry has a filled button.** A missed dose further down keeps "Aldım" as an outline (it is filled when nothing is lit), without "10 dk ertele", which comes too late. Small filled buttons are at least 104 wide.
- **Without a time** a sign of 20 in `inkSoft` stands where the times stand; lit it gets the same pill (34 x 32, from 13). A question carries the face of whoever asks at its end. A birthday begins with the face (28), the cake stands quietly at the end.
- Past entries are `inkSoft` with a small tick. At most one stands above the lit one; if more are done they fold into one line, "3 tamamlandı", so that what matters is always the first or second line. A missed dose never folds: its time is `warn` and it keeps "Aldım". A ticked task is green for 2 s and then goes into the same line.
- When the mood is given, one line is left: the question, the chosen face (40) and "Değiştir". The sentence is offered once, in the toast: "Ailen görecek · **Bir cümle ekle**" ("Your family will see it · Add a sentence"). Once written, it stands below in quotation marks. Appointments show who takes part, not me.
- If a part of the day could not be loaded, one line in `warn` stands where otherwise "Çevrimdışı" stands: "Listenin bir kısmı yüklenemedi. **Tekrar dene**" ("Part of the list could not be loaded. Try again").
- **Left out**: section titles, icons per kind, a progress ring, the feed (it lives in the family sheet and in Menü).
- Empty: the date, one line "Bugün sakin", and the mood.

### `daily/simple`: one screen for somebody of eighty

- Day and date as the title, then five tiles of the same height with 12 between, at least 96: İyiyim, Ara, Mesajlar, İlaçlarım, Yardım iste. Icon 40, word 26. The first tile is the one main action (`action`), the last one is red.
- What is new stands at the end of the tile, large: faces, "2 yeni", the time of the next dose. Only one of them is lit: a due dose before new messages.
- "Ara" and "Ailem" are one tile: the people with picture and place in words, one call button each. That is why there are five tiles and not six.
- Larger text: the list scrolls, "Yardım iste" stays at the lower edge. On a small phone the tiles may be 88 when all of them fit then.
- **Nobody has to know that one can swipe.** What is longer than the page ends above a button with a place of its own, a pill of 56 in the middle: "Devamı" / "More" goes on, tile by tile, and at the end "Başa dön" / "Back to the top". What is cut fades over 20. It is `sun` while the one lit tile is still below it, otherwise `card`. This holds for every page of this mode, also for a question with many words. **A question whose words do not fit** (`health/consent` with large letters) has "Devamı" where its yes will be, filled like it; the yes takes the place once the last word was in sight. The no stands below it the whole time. Nobody agrees to what they have not seen.
- **The green tick only says that somebody has it.** What waits for the internet, "10 dakika sonra" and "Almadığını kaydettik" have a calm disc in `line` with `clock` or `minus` in `inkSoft`, "Gönderilemedi" has `x` in it: whoever does not read sees the difference. **Where nobody can write any more** there is only "Tamam", which takes the message away; "Tekrar dene" and "Sil" stand below everything that may work later.
- **Fambrella is off on the other phone**: the message is sent, but nobody sees it now. No tick and no "Gönderildi": the disc with `clock`, "Mesajın bekliyor", and below it "Ayşe bunu ancak Fambrella’yı yeniden açınca görür." The same in the conversation of the family while nobody at all has it on, and then "İyiyim" answers "Ailen sonra görecek" with `clock`. In "Kişi seç" the face is pale with the pause sign.
- **The page of the red tile** says whom it reaches and whom not, on a line of its own: "Ailene hemen haber verilir ve nerede olduğunu görürler." and "112 aranmaz.", with the number of the country.
- The gear is quiet, 48, and opens a question before anything changes: "Büyük butonlardan çıkılsın mı?"
- A tap answers at once in words and with a sound: "Ailene haber verildi", the whole tile, for 3 seconds.
- **`daily/simple-call`** is "Ara": "Kimi arayalım?", one tile per person with a face of 64, the name and the place in words ("Okulda", for a place with its own name that name, nothing if it is not known). The whole tile calls. Whoever has no number is not there. The tiles share the height, at least 96.
- **"Mesajlar"** opens where something waits, otherwise where something was said last. The name is the title, "Kişi seç" stands opposite "Geri". The last three messages, or all new ones, are cards with face, name, time and words in `title`; "Konuş" and "Yanıt seç" stand side by side below. **One thing is lit**: the first new voice nobody has heard ("Dinle", 72 high), otherwise "Yeni mesaj: Ayşe" from elsewhere, otherwise the last voice nobody has heard. What was sent is told on a page of its own with "Tamam" and "Yanlış bastım". A microphone that is not allowed has two buttons, "Ayarı aç" and "Yanıt seç", and no sentence.
- **"İlaçlarım"** asks one question at a time, "İlaçlarını aldın mı?", with everything of that hour, "Aldım" and "10 dakika sonra sor". After the answer a page says what was written down. When somebody had marked the dose before, that page is replaced by "Zaten işaretlenmiş" / "Already marked" and by whom and when, until "Tamam" (`simple/medicine marked before`). When nothing waits, it is the day.
- **The health card** has no tile. A yes to what somebody has entered leads to it, and so does every link to one's own card: one `card` with label in `body` and words in `title`, in the order of the locked phone. It is only read; whoever wants to change it uses the ordinary pages.
- **In this mode the arrow back carries its word**, "Geri" as `heading`, 56 high, on every page. An arrow alone has to be learnt.

### `daily/mood-week`, `daily/mood-week-empty`: how were we

- One strip of 60 per person: face of 44 at 20, seven discs of 30 from 76 to 340 (they have 1.5 of air around their ink, so their boxes begin at 74.5). Today is last and in 600, I am last.
- **One face is yellow: mine of today**, the only one I can still change. Tapping it opens the five faces. All others are the same grey, so that nobody stands out, neither with a good week nor with a bad one.
- A day without a mood is a dot of 6. It means nothing and nobody is reminded of it.
- Below stand the sentences of the chosen day, faces of 28 at 20 and words at 76. A tap anywhere in the column of a day, or swiping, chooses it: its name turns `ink`, the heading becomes "Salı". The columns are 39 wide, so the whole height of the week is their touch area. Without sentences the heading is gone too.
- Large text: the names of the days grow to 15 at most.
- **Left out**: averages, curves, streaks, a key to the faces, any word about a low day. The close contacts are told on that day, not here.
- Empty, until somebody in the family has chosen a face: the question, and the five faces (52, from margin to margin) stand where otherwise the button is. The first mood is one tap.

### `daily/feed`, `daily/feed-one`, `daily/feed-empty`: what happened today

- `FbTimeRow`, newest first. The title is the first day; "Dün" and then the dates are headings (24 above, 6 below).
- **The word says what or where, the face says who.** No sentences: "Kuzguncuk" with four faces. That is also why it needs no declension in any language.
- **Folding**: whoever comes to the same place within two hours is one entry, with the time of the first and all faces. Leaving is not an entry of its own, it stands below the arrival.
- **Filter by person without a control**: a face at the end is 48 to touch and leaves only this person (`daily/feed-one`): name as the title with the face of 60 as on the person's own page, every day has its heading, no faces in the lines, back shows everybody. With several faces a sheet asks first which of them. No funnel: whoever is not in the list has done nothing one could filter.
- Tapping the words leads to where the thing lives: the day of that person, the list, the medicine.
- `warn` for what went wrong and is over, `sos` for what is still going on. Nothing else has a colour, nothing has an icon.
- Empty: `FbEmpty`, picture `places`, one button, because without places nobody arrives.

| Type | Word | Line, tr | en |
|---|---|---|---|
| `place.arrived`, `place.left` | the place | 15:10 ayrıldı / ayrıldılar, with me ayrıldınız | Left at 15:10, with me You left at 15:10 |
| `trip.*` | the destination | Yola çıktı, then 18:55 vardı | On the way, then Arrived 18:55 |
| `checkin.ok` | İyiyim | “…” | I’m OK |
| `checkin.help` | Yardım lazım (`sos`) | “…” | I need help |
| `checkin.unanswered` | Nasılsın? | Yanıt vermedi / Telefona ulaşılamadı (`warn`) | How are you? No answer / Phone can’t be reached |
| `sos.started`, `sos.ended` | SOS | Sürüyor (`sos`), then 14:20 bitti | Still going on, then Ended 14:20 |
| `timer.alerted`, `timer.done` | the note, or Süre doldu | Yanıt yok (`sos`), then 22:41 İyiyim | No answer, then “I’m OK”, 22:41 |
| `siren.rung` | Siren | the message, or Duyulmadı (`warn`) | Not heard |
| `phone.off`, `phone.on` | Telefon | Kapandı, pil %6, then 09:10 açıldı | Phone. Switched off, battery 6%, then On again since 09:10 |
| `dose.missed`, `dose.late` | the medicine | 21:00 dozu alınmamış görünüyor (`warn`) / geç alındı | The 21:00 dose may have been missed / taken late |
| `med.low` | the medicine | 5 gün yeter | Lasts 5 days |
| `mood.set` | “the note”, or Ruh hali | none, the face of 28 stands before the person | Mood |
| `list.done` | the list | Tamamlandı, 14 ürün | Done, 14 items |
| `task.done` | the task | Yapıldı | Done |
| `event.added`, `.changed`, `.removed` | the title | 3 Ocak 15:30 / Yeni saat: 16:00 / Takvimden silindi | January 3, 15:30 / New time: 16:00 / Removed from the calendar |
| `member.joined`, `.left`, `.role` | the name | Aileye katıldı / Aileden ayrıldı / Artık yönetici | Joined the family / Left the family / Admin now |
| `place.added` | the place | Yeni yer | New place |

An end on another day carries that day: "Dün 14:30 açıldı" / "On again since yesterday, 14:30". That is why the English lines have no "at". An unknown type is left out.

## f-sos

### `sos/rest`: help is one press away

- What to do stands **above** the button, where the hand does not cover it. The button is 216, its centre slightly below the middle for the thumb.
- **The family stands above it as an umbrella**: faces of 40 on an arc of radius 150 around the centre of the button, 30 degrees apart, closer when there are more than five, at most nine, the last one "+3". Those are the people who will be alerted. The same faces stay in place when the SOS runs and then say who has seen it and who is coming.
- **Nobody else is in the family yet**: no faces, and the line does not promise any: "Haber alacak kimse yok. Acil durumda 112 numarasını ara." / "There is nobody to tell yet. In an emergency call 112." With emergency contacts who really get a text message from this phone: "2 acil durum kişine SMS gider, 112 aranmaz". The button works as always.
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

**Signs**: the beacon is loud help, red when somebody needs it, `ink` for the siren one sounds oneself. The umbrella is the family and never SOS.

**At rest the room of a second button stays free**, so that the disc does not move when the hold ends and the finger still lies on it. What comes later (a third button, the rows of who was not reached) lets it glide up once, 200 ms.

**One panel of the umbrella as wide as the phone** (full-screen alerts over the lock screen, built by `n-alert`): the panel hangs down to 55 % of the height, its arch 44 deep, tips at the edges of the screen; with a single button it hangs down to 65 %. In it, centred: the face of 112 with a ring of 4 in the text colour, the answer as `display` in at most two balanced lines, one line in `heading` 500. Under the arch the answers: 72 high, radius 20, `heading`, 12 apart, 36 from the lower edge, the likely one first. **Red panel: somebody is in danger. Yellow panel: somebody asks for you.** There is no third kind. The panel breathes slower than once a second, with reduced motion it stands still. Everything else on the screen is empty.

**The way to one's own button, on two of these cards**: somebody else's SOS (loud and silent) and the siren have a small ring "SOS" at the top end, below the clock: 48, 1.5 wide, the text colour of the panel at 40 %, 12 from the edge. It opens one's own `sos/rest` to hold and starts nothing. On a locked phone the card covers everything, and whoever sits in the same car must not have to look for the button. "İyi misin?" and `sos/crash` do not have it, because "Yardım lazım" stands there already.

### `sos/rest-first`, `sos/practice`: the first visit

- **The first visit shows the real button, at once.** Somebody may open this tab for the first time in a real emergency; nothing may stand between them and the button, no practice, no explanation, no question.
- Until somebody has practised once or has sent a real SOS, a quiet row stands above "Sessiz SOS": "Alıştırma yap" with "Kimseye haber gitmez" at its end. It vanishes for good afterwards. The disc stands at the same place with and without this row and in the practice, so the button never moves under a finger.
- `sos/practice` opens only on that tap (or from Menü, "SOS’u dene"): a page of its own with a back arrow and without the tab bar, the title "Alıştırma", the line "Kimseye haber gitmez". The disc is empty instead of red, so nobody takes one for the other. The ring closes, the faces answer one after the other as they would in earnest, then "Böyle çalışır" / "Kimseye haber gitmedi" with "Tamam" and, for whoever came here in earnest, "Gerçekten yardım lazım".
- The line of `sos/rest` is "Konumun ailene gider, 112 aranmaz" / "Alerts your family, not 112", with the number of the country: most people believe the opposite.

### `sos/closed`: the licence has ended

- As a rule (`LICENCE_ALARMS=open`) the tab is `sos/rest` with an X instead of the tab bar and without the row for practising: a real SOS goes out, silent ones too, and others are heard. Whoever opens the closed app while somebody of their family is in danger sees the red strip under the clock, "Zeynep yardım istiyor"; it leads to `sos/received`. The big buttons have the same strip, because they have no map either.
- With `LICENCE_ALARMS=closed` nobody would come, so nothing on the page may look like it: no faces, no hold. The title "Fambrella bu telefonda kapalı", the line "SOS çalışmaz. Acil durumda 112 numarasını ara" / "SOS does not work. In an emergency, call 112", and on the red disc a phone and the number; one tap dials it. Below it, quietly, "Yeniden aç" / "Switch on". Silent SOS, practice and the pages behind them are this page then.
- An SOS from before runs to its end in both cases, with its strip and its pages. Nobody is taken away from the page of an SOS because the licence or the sign-in ends; the app closes when they leave it.

### `sos/running`, `sos/running-sms`: does somebody know?

- The composition of `sos/rest` stays where it is; the disc is no longer a button, so it loses its fill: `sosSoft`, a ring of 4, the time since the start in 64 px tabular figures, "SOS açık" below. The ring breathes.
- The title is always the best news so far: "Gönderiliyor", "Nermin: telefonu çalıyor" / "Nermin’s phone is ringing" as long as it is only one of several (its line: whoever answers appears here), "Ailene ulaştı", "Nermin gördü" or "3 kişi gördü", "Ayşe geliyor" or "2 kişi geliyor". Its line: "4 dakika uzakta", from two minutes after the start on "13 dakika uzakta, 12 dk önce yola çıktı" / "13 minutes away, set off 12 min ago": the first number comes from where the helper is now, the second says that it is not a fresh promise. Without internet: "SMS gönderiliyor", then "SMS gitti". If nobody was reached after 20 s: "Henüz kimseye ulaşılamadı", and the line sends you to the red button.
- "Acil çağrı 112" is the one filled button. "Güvendeyim" has to be **held** for 2 s, the button fills from the start side, then the phone asks for its own lock, if it has one; a short tap turns its label into "Basılı tut" for 3 s. Afterwards a toast says "Ailen güvende olduğunu biliyor" with "Yanlışlıkla bastım" as its action.
- No tab bar. Android's back leaves the page, the SOS goes on: a red strip "SOS açık · 1:24" under the clock of every screen leads back.
- Never an error message here. What does not work is said as what happens instead.

### `sos/alarm`, `sos/received`: Zeynep yardım istiyor

- The alert first, over everything, then the page. "Geliyorum" answers and opens the page, "Ara" calls, "Acil çağrı 112" stays quiet.
- The page is **home itself**: Zeynep's panel is red and hangs down, the map shows where she is and how she got there (line of 4 in `sos` with a white edge of 2), the canopy shows with the same small signs who has seen it and who is coming. Several emergencies are several red panels.
- The page has an X at the end of the title and no tab bar. Sheet: title, the usual line, "Geliyorum" and "Ara" next to each other (56), then who is coming with minutes, then the emergency number with the coordinates to read out in tabular figures. After "Geliyorum" that button becomes "Yol tarifi". Pulled up: the track with times, and "SOS’u bitir" / "End the SOS" for admins (a button says what it does, "SOS bitti" is what stands there afterwards; the question then is "Zeynep güvende mi?", the answer "Evet, SOS’u bitir" / "Yes, end the SOS"), only when Zeynep is a child or an elder and never for a silent SOS.
- **"Geliyorum" without internet** (`sos/received-waiting`): she must not be believed to know. Below the title the clock with "Zeynep henüz haber almadı" / "We haven’t told Zeynep yet" and "İnternet gelince haber verilecek" / "They’ll know when the internet is back". Now "Ara" is the filled button, because a call works without internet, and "Yol tarifi" stands next to it as an outline. "Henüz ulaşmadı" would read as if the helper had not arrived. As soon as the server has it, the page is the usual one.
- **One's own SOS from here**: the last row, directly below the emergency number, "Bana da yardım lazım" / "I need help too" with the siren. It opens the page of the red button, which has to be held, so a wrong tap alarms nobody. It is missing while one's own SOS is running, the red strip leads there then. No second red button: whose SOS it is must be clear without reading twice. The alerts themselves stay with their one question; every answer closes them, and "Yardım lazım" is one of the answers to "İyi misin?".

### `sos/silent-start`, `sos/silent`, `sos/silent-end`, `sos/silent-people`, `sos/silent-alarm`

- **Start**: nothing red, nothing that can be read from a distance. The disc of 168 in ink stands **first**, because whoever needs it has no time to read; below it, for whoever looks at the page in peace, the words of PLAY.md 5.6. Their list of three ticks is laid out as they will look. One sentence of ours: "Bitirmek için listenin adını basılı tut." / "To end it, hold the name of the list."
- **Running** (`sos/silent`) **is** the page of `plan/shopping`, with the real components, in the person's language, with things every household buys. Three rows speak: they sink into "Sepette" one after the other, one in the basket is sent, two seen, three someone is coming. She only has to count them. The rest works like any list, but only in memory: a list that does not answer gives itself away. If somebody takes one of the three out again, it goes back with the next news. Back leads to home, which shows nothing. Started from the tile, the shortcut or the watch, no page opens at all.
- **End** (`sos/silent-end`): holding the name of the list for 2 s opens it, "Bitir" asks for the phone's lock. She may be ending it in the place where she is hiding, so it speaks the language of a list: "Liste bitti mi?" / "Is the list done?", below it who knows ("Nermin geliyor, Kemal ve Zeynep gördü"; nobody yet: "Henüz kimse görmedi" / "Nobody has seen it yet"), then "Bundan sonra kimler görsün?" / "Who may see it from now on?" with a switch for each person who was left out and used to see her position. On means as before. Nobody was left out: only title, line and button. Afterwards the page closes without a word.
- **With a screen reader** nobody can hold a name for two seconds. So the name of **every** list has the same action, double tap and hold, and says the same words, "Adını değiştir" / "Rename". On a list of the family it renames, on this one it opens the end. Whoever listens in hears no difference between the two. The start page says it to a screen reader before it is needed: "Bitirmek için listenin adına çift dokunup basılı tut. Her listede olduğu gibi “Adını değiştir” der, ama burada bitirir."
- **Who gets it** (`sos/silent-people`): the row "Kime gider" is the same for everybody and shows **no value**, so that nobody can see from outside whether a choice was made. The phone asks for its screen lock before it opens; the page is black in the list of recent apps and closes when the app is left. At least one person or contact stays chosen. No other screen, no notification, no export, no "Koruma durumu" mentions it. The last lines say what those who are left out learn (nothing) and what the end will ask. The contacts from outside get an SMS only when nobody chosen is reached or reacts. Two lines below a name exist besides "SMS ile": a contact who is off because the number belongs to somebody left out reads "Mehmet ile aynı numara" / "Same number as Mehmet" and can be switched on all the same, and somebody chosen who has left reads "Artık ailede değil, SMS alır" / "No longer in the family, gets the text message".
- **The others** (`sos/silent-alarm`) read the instruction before the name: "Arama, mesaj atma". Only "Konumu göster" leads on. The page behind it is `sos/received` without "Ara", with the same instruction as its line, and with the faces of those who were told.

### `sos/siren`, `sos/siren-running`, `sos/siren-alarm`

- The faces on the arc choose who hears it: chosen ones in full colour with a tick, the others pale. The title follows: "Zeynep duysun", "Zeynep ve Can duysun", "Herkes duysun"; with nobody chosen "Kim duysun?" and the disc is pale. Who does not allow it cannot be chosen; tapping says why.
- The disc is `ink`, not red: a siren is a call, not an emergency. Hold 2 s.
- Reasons as chips (one chosen or none), or own words. Both are optional.
- Running: the disc is "Durdur" (one tap), the time and the message stand in the line. Below only those who need a word: who answered, who could not be reached with a text message and a call instead. After three rounds: "Yanıt yok" and the same two ways on.
- The alert has one answer, "Buradayım". Afterwards it offers to call back.
- **Left out**: a list of the last sirens. They stand in Akış, "Siren çaldın" and "Sana siren çaldı".

### `sos/crash`

Red panel, a ring of 200 (10 wide) that empties in 30 s, the number in 88 px. "İyiyim" first, because that is what most people will need, "Yardım iste" in red below: it starts an SOS to the family. **"Yardım iste" is always the family, "yardım çağır" and "Acil çağrı 112" always the number.** The sound rises, the screen does not flash faster than the ring.

**Trying it** is a sheet like the one of the siren (`siren/try`), not a page of its own: "Kaza uyarısını dene" / "Try the crash alert", "Telefonun 30 saniye yüksek sesle çalar ve titrer. Kimseye haber gitmez." / "Your phone rings loudly and vibrates for 30 seconds. Nobody is told.", "Dene" and "Vazgeç". What "İyiyim" does the alert shows by itself.

## f-safety

### `safety/question`, `safety/timer-due`: yellow panels

- **İyi misin?** Who asks and since when. Two answers of the same size. For inactivity there is no face: the umbrella mark of 112 stands in its place and the line says "Bugün hiç hareket görmedik".
- **Süre doldu**: the two minutes that are left as the largest thing on any screen (96 px), then who will be told, in words and faces. "15 dakika daha" sets the timer again.

### `safety/protection`, `safety/protection-ok`, `safety/stop`, `safety/stopped`: can my family reach me

- **The title counts down**: "2 ayar eksik", "1 ayar eksik", "Telefonun hazır". Somebody of 72 can read it out on the phone, and the grandson knows how far she is.
- What is missing stands first, in the order of the table. It is told by **what happens**, not by the name of a setting; the reason below it uses the words of the button. Icon 24 in `warn` at 20, words at 60, 12 above and below, hairline from 60.
- The first problem is `heading` and has no arrow: the one button at the lower edge fixes it. The others are `body` with an arrow and open their own setting at once.
- Coming back, the solved row gets its tick and moves down (300 ms); title and button go on to the next. If nothing has changed, one more line says which switch it is. For a setting of the phone's maker that line is there from the start.
- **24 below, quiet**: rows of 48, tick of 20, all `inkSoft`. First whether the phone is connected right now, with the faces it is connected to; tapping opens **`safety/days`**: a sheet with one line per day in words, no chart, because most days have nothing to say. Only the worst day is `warn`, and only while a setting causes it. "Diğer 6 ayar tamam" folds out.
- 20 below, as the last line, "Korumayı durdur".
- **`safety/stop`**: a sheet with three points on what no longer works and one on what still does, "SOS yine çalışır". The third says who is told and why: "Yakınların bunu öğrenir, çünkü hareketsiz kalırsan da fark edilmez" / "Your close contacts are told, because nobody would notice if you stopped moving". After "Durdur" the phone asks for its own lock, if it has one.
- **`safety/stopped`**: the same picture gone pale, the own face with the pause sign, and one `tall` button. At home the canopy is rolled up at the same time (`map/protection-off-me`). The faces stay where they were on the page before, directly below the line, so nothing jumps under the finger.
- **All is well**: not a green tick but the family around the own face, because it is they who can now reach it. Own face 112, faces of 44 on a radius of 124, 30 degrees apart. "Sireni dene" is an outline button: nothing has to be done here.
- **For a member, seen by an admin (`safety/protection-person`)**: "Kemal: 1 ayar eksik" with the face, the same rows without arrows, then the way to the page, to say on the phone, and "Ara". Nobody can fix it from afar. All is well: "Kemal ulaşılabilir" / "Kemal can be reached" with the two quiet rows and no button. The face says what the page says: connected in full colour, away with the no-signal sign, app or protection off with the pause sign.
- **Left out**: percentages, a traffic light, the names of permissions.

| State | Title and line, tr | en |
|---|---|---|
| something is missing | 2 ayar eksik / Böyle kalırsa ailen sana her zaman ulaşamaz | 2 settings missing / Until then, your family cannot always reach you |
| all is well | Telefonun hazır / Ailen sana şu an ulaşabilir | Your phone is ready / Your family can reach you right now |
| no connection | Şu an bağlı değilsin / İnternet gelince kendiliğinden bağlanır | You are not connected right now / It connects by itself once there is internet |
| stopped | Koruma kapalı / Ailen sana ulaşamaz, SOS yine çalışır | Protection is off / Your family cannot reach you, SOS still works |

`location` and `backgroundLocation` are one line, so there are eight. What a phone does not have is not counted.

| Guard | Missing, tr / en | In order, tr / en | Button, tr / en |
|---|---|---|---|
| `battery` | Bağlantı sık sık kopuyor / The connection keeps dropping | Pil kısıtlaması yok / No battery restrictions | Pil kısıtlamasını kaldır / Remove battery restrictions |
| `silentOverride` | Siren çalmayabilir / The siren may stay silent | Siren “Rahatsız Etmeyin” açıkken de çalar / The siren also rings in “Do Not Disturb” | Sirene izin ver / Allow the siren |
| `fullScreen` | SOS kilit ekranında açılmaz / SOS does not open on the lock screen | SOS kilit ekranında açılır / SOS opens on the lock screen | Kilit ekranına izin ver / Allow the lock screen |
| `notifications` | Bildirimler gelmez / Notifications do not arrive | Bildirimler gelir / Notifications arrive | Bildirimlere izin ver / Allow notifications |
| `location` | Uygulama kapalıyken konumun gitmez / Your location is not sent while the app is closed | Uygulama kapalıyken de konumun gider / Your location is sent while the app is closed too | Konuma izin ver / Allow location |
| `unused` | Aylarca açılmazsa telefon uygulamayı uyutur / If not opened for months, the phone puts the app to sleep | Telefon uygulamayı uyutmaz / The phone does not put the app to sleep | Uyutmayı kapat / Turn off sleeping |
| `exactAlarm` | Hatırlatmalar gecikebilir / Reminders may come late | Hatırlatmalar zamanında çalar / Reminders ring on time | Alarma izin ver / Allow alarms |
| `sms` | İnternet yoksa SOS SMS ile gitmez / Without internet, no SOS goes out by text message | İnternet yoksa SOS SMS ile gider / Without internet, the SOS goes out by text message | SMS iznini ver / Allow text messages |

Total silence is worse than all of these and stands above them, icon in `sos`: "Siren çalmaz / Telefon tamamen sessizde" (The siren does not ring / The phone is in total silence).

### `safety/timer-start`, `safety/timer`: one sentence, three pages

- **The same sentence goes through the whole story.** At the start it is the title, and what one can change in it is `ink`, the rest `inkSoft`. While it runs its number has grown to 176. When the time is up (`safety/timer-due`) the panel turns yellow. Nobody has to learn what a safety timer is.
- **Start.** The segments change the number, the faces change the names, the title follows at once. "Başka" opens the wheels. Faces of 52 from margin to margin, chosen ones with a tick, the others pale, as in `sos/siren`. At the start 30 minutes and the close contacts are chosen; without anybody the button is pale.
- The field is the reason in one's own words, hint "Ne yapıyorsun?" (What are you doing?). It becomes the head of the running timer and is what the others read.
- Two sentences below it, `caption`: what the chosen people see, and what happens when none of them can be reached: "Onlara ulaşılamazsa ailen haber alır, ama yerini görmez." / "If they cannot be reached your family is told, but does not see where you are."
- It runs only once the server has it. Without a connection the page stays and says "Süre başlamadı, bağlantı yok" (The timer did not start, no connection).
- **Running.** The wide panel of the alerts (crest 440, depth 44) in `canopy`. Yellow asks, red warns, ink is the umbrella at rest: it is not an alert. Number 600, 176/176, letter spacing -0.05 em, moved 0.065 em to the start so that it stands in the middle; the digits are 125 high, about 20 mm, readable from two metres. Faces of 56 with a white ring, 24 below the sentence.
- Whole minutes only, ticking seconds are not calm. From 100 minutes "1:45" and "saat içinde" (hours to say). The page keeps the screen on.
- "İyiyim" ends it, "15 dakika daha" adds to what is left, back leaves it running: then it stands above Bugün and in the notification.
- SOS is a ring at the end of the bar (48, 1.5 wide, `onCanopy` 40 %): within reach, but red would make this page an emergency.
- Large text: the number shrinks to 128 and gives its room to the sentence.
- **Left out**: a ring that runs down, start and end time, a map.

### `safety/person`: what happens if Kemal does not move

- The title says who is told first, the faces (44, 12 apart) are the same sentence to touch: each of them and "+" open `family/person-first`. Nobody chosen: "Kemal için bütün aile haber alır" (The whole family hears about Kemal).
- **Every row is an "if", its line is the "then".** Rows from 20, no icons.
- An arrow where there is something to choose: hours and from when to when ("Gündüz" is 09:00 to 22:00), or 10, 15, 20 and 30 %. **A switch only where there is nothing but on and off**: the whole row switches, and whoever wants to change "4 saat" must not turn the alarm off by it.
- **`safety/inactivity`**: the title is the question, the segments answer it, the two chips are the hours of the day, and the line below says when the first question can come at all, which moves with both. 8 below it a second `caption` says what counts, and what we cannot know: "Telefonunun kilidini açması ya da onunla yürümesi yeter. Başkası kullanırsa anlayamayız." / "Unlocking their phone or walking with it is enough. We can’t tell if someone else does it.", about oneself "Telefonunun kilidini açman ya da onunla yürümen yeter. Başkası kullanırsa anlayamayız." / "Unlocking your phone or walking with it is enough. We can’t tell if someone else does it." Not "telefonunu açması": answering a call would be meant too, and calls do not count. The line stays when the one above it is a warning. The battery has the same sheet with 10, 15, 20 and 30 %. Off for this person: the same sheet with "Aç" / "Switch on".
- **`safety/inactivity-off`** asks until when: 1 gün, 1 hafta, Ben açana kadar (1 day, 1 week, Until I switch it on), each with the day on which it starts again. What it means stands right above the button, and the button repeats the answer. Then the line on the page says "6 Ocak gününe kadar kapalı" (Off until January 6) in `warn`, and the row below is about the whole day: "Telefonuna 45 dakika ulaşılamazsa" (Phone can’t be reached for 45 minutes).
- Only for children and elders. The person is told what was changed and by whom; the last line says so before.
- **Left out**: the minutes between the steps, which are the same for everybody. Crash detection and who may sound a siren are in the person's own settings.

### `safety/mine`: what happens if something happens to me
- "Güvenlik" in the menu: the page of `safety/person` about myself, in the same form. Above who is told first, then every row an "if" with its "then", so that one can read it once from top to bottom and knows everything. What is off says "Kapalı".
- **Fambrella is off on a phone.** Nobody may believe that this person is watched over or is told.
  - *The person the page is about* (`safety/person-app-off`): "Kemal için haberler durdu" / "Alerts about Kemal have stopped", "Fambrella telefonunda kapalı. SOS’a basarsa yine haber alırsınız." / "Fambrella is off on this phone. You are still told about an SOS." (the second sentence only while an SOS works without a subscription), the pale face with the pause sign, no faces of who hears first. "Yeniden açılınca" / "Once it is on again" stands above the rows, which are titles in `inkSoft`. One button: "Ara". The same page when the person has stopped the protection: "Koruması kapalı. …".
  - *Somebody who was to be told first*: left out of the title, the face pale with the pause sign, one row "Mehmet: Fambrella telefonunda kapalı. Başka birini seç."
  - *Somebody chosen for the timer* (`safety/timer-start-app-off`): not among the faces and not in the title. Below the faces a row like on the page after the time is up: "Mehmet haber alamaz" / "Mehmet won’t be told", "Fambrella telefonunda kapalı", at the end the telephone.
- "SOS’a basarsan" opens the emergency contacts, "Kaza yaparsan" the crash detection with its sensitivity and the honest sentence that it can miss a crash, "Telefonunda siren" the choice family, close contacts, nobody.
- "Sessiz SOS" says the same to everybody, "Kime gideceğini seç", and never what was chosen. "SOS’u dene" is `sos/practice`.
- All rows have the arrow here, also the last two, so that the column stays even.
- **`safety/crash`**: that it can miss a crash and can be wrong is the first thing one reads, not small print. The three steps of `sensitivity` are words about an impact, never "low, normal, high"; without the switch they are gone. "Dene" shows the alert of `sos/crash` with "Bu bir deneme, kimseye haber gitmez".
- **`safety/siren-who`**: applies at once and closes, because it is about my own phone. "Hiç kimse" says what still rings.
- **Alone in the family**: the same words as for the location, a question and when it is answered: "Bir şey olursa kim bilsin?" / "Who should know if something happens?", below it "Aileden biri katılınca burada seçersin." / "You choose here once somebody joins.", the button "Davet et". The rows below stay true ("Haber alacak bir acil durum kişisi ekle").

### `safety/asked`, `safety/asked-told`, `safety/asked-ok`: what became of my question

- The title is the answer as of now. The list is the escalation with its real times: what was is `inkSoft`, what is happening is lit, and **what will happen has its time too**. So one sees that one may wait, and until when one can still call before others are told.
- Faces at the end say who. A step that will not come does not stand there.
- "Ara" is the filled button, calling is better than waiting. "Soruyu geri al" stands below it for whoever asked, as long as nobody else knows. **Once somebody else has been told** it gives way to "Konuştum, iyi" / "We talked, all is well" (56, outline, 12 below), for the one who asked and for everybody who was told: whoever has reached her on the phone says so, and all of them hear who said it.
- After the answer the future is gone. The last line is the answer in their own words, otherwise "İyiyim", with the face. No button is left.
- **Help is asked for**: the lit time is `sos` with white figures instead of yellow, the line says "Yardım lazım". "Ara" and "Haritada göster" stand below.
- Asked everybody: one row per person with the last step, tapping leads here. When everybody has answered, "Herkese sor" is an outline: a filled button after good news reads like "Tamam", and this one rings on every phone.
- **On the phone that was asked**, after "İyiyim": the picture with the tick and "Ayşe haber aldı", below it one field that asks "Bir şey eklemek ister misin?". No example in it: grey words under "haber aldı" read as if they had been sent. Without internet "Ayşe henüz haber almadı" / "Yanıtın internet gelince kendiliğinden gider".
- **The question ended without an answer**, because she used her phone or arrived: "Yanıt vermene gerek kalmadı" / "No need to answer any more", below it "Telefonunu kullanınca soru kapandı." / "The question closed when you used your phone." or "Varınca soru kapandı." / "The question closed when you arrived." Never "gördük" (we saw): the app looks after people, it does not watch them.
- After "Yardım lazım": "Yardım istedin", who was told and whether it reached their phone, each with the telephone, then "SOS başlat" and "İyiyim".

| State | Title, tr | en |
|---|---|---|
| waiting | {name} henüz yanıt vermedi | {name} has not answered yet |
| OK | {name} iyi | {name} is OK |
| help | {name} yardım istiyor | {name} needs help |
| out of reach | {name}: telefonuna ulaşılamıyor | {name}: phone can’t be reached |

| Step | Ahead or now, tr | Past, tr | en |
|---|---|---|---|
| asked | | Sordun, telefonuna ulaştı | You asked, the phone received it |
| | Sordun, telefonuna henüz ulaşmadı | | You asked, the phone has not received it yet |
| louder | Daha yüksek sesle soruluyor | Daha yüksek sesle soruldu | Asking again, louder / Asked again, louder |
| again, if I may not sound a siren there | Tekrar soruluyor | Tekrar soruldu | Asking again / Asked again |
| close contacts | {name} haber alacak | {name} haber aldı | {name} will be told / was told |
| family | Bütün aile haber alacak | Bütün aile haber aldı | The whole family will be told / was told |

## f-health

### `health/consent`, `health/consent-asked`: only if I want
- Once, before the first medicine, the first line of the card or the first mood, and never in the first minutes. The words are those of PLAY.md 5.5, all of them and unchanged; nothing is ticked beforehand. "Şimdi değil" leads back and is as large as "Kabul ediyorum".
- Picture `meds` (184) in the free space above, title, the long sentence as `body`, "Kabul ediyor musun?" as `label` with the rest of its line, the last sentence as `caption`. With large text the picture shrinks to 120 and the text scrolls.
- **Somebody else has written something down for me**: their face (112) in the place of the picture, "Ayşe senin için ilaç ekledi" / "Ayşe added a medicine for you", with the line "Sen kabul edene kadar onu yalnızca giren kişi görür." / "Until you agree, only the person who entered it can see it." Until the answer Ayşe reads on her side "Nermin henüz kabul etmedi" / "Nermin has not agreed yet". The other titles: "… sağlık kartını doldurdu" / "… filled in your health card".
- Taking it back is a line in "Gizlilik ve verilerim" and asks once, because everything is deleted.

### `health/meds`, `health/meds-missed`: what do I take now, and is there enough

- Bugün answers *when*, this page answers *what*. Above stands the dose that is due, exactly the lit entry of `daily/today`. 20 below it stands every medicine **once**, with its day in one line and how long it lasts at the end, sorted by the next dose.
- **A medicine**: 12 above and below, hairline from 20. Name `body`; its times `body` in `inkSoft`, 20 apart, wrapping. Taken: a tick of 16, 4 behind the time. Due now: the time in `ink`. What went wrong is a word and not a sign, because a ring behind "21:00" reads like one more zero: "21:00 alınmamış görünüyor" in `warn`, "21:00 atlandı". Nobody knows whether somebody took it without telling us, so no page says that it was not taken.
- **Who hears of a missed dose** is the last row of a medicine: "Alınmazsa Mehmet haber alır". `warningCircle` in `warn` instead of the icon only when the close contacts do not hear it, with the reason below. In the list it stands only when nobody at all would hear it.
- **The app of the person is off**: "Hatırlatmalar durdu", with their pale face and the pause sign, on their page and in every list where they have a row.
- **How long it lasts** is all we say about stock: the last day if the box reaches that far ("Son gün 3 Ocak"), otherwise the days ("12 gün yeter"), in `warn` at 5 days or less. If nobody counted the box, nothing stands there.
- Several medicines at one time are **one** entry with one "Aldım": "Antibiyotik ve Magnezyum", from three on "3 ilaç" with the names as its line. Tapping the entry opens the doses one by one; "Atla" is there too.
- After "Aldım" the entry closes (200 ms), a toast offers "Geri al" for 5 s, the title moves on. A missed dose keeps the entry and "Aldım"; its time is `warn` instead of yellow. When somebody had marked the dose before, a toast says who and when: whoever hears nothing takes the tablet again.
- A medicine opens the page it was added on, filled in. There is no page of details in between.
- "Son 7 günde hepsi alındı" leads to the week and is the line that stands there.
- 22 below: one row for everybody whose medicines I may see. If a dose was missed there, the row moves above my own medicines and its line is `warn`.
- **Somebody else** (`health/meds-missed`): the same page, the name is the title. After a missed dose there are two answers under it (56, 12 between): call first, then "Aldı", for what one heard on the phone. Close contacts may look but not edit, so for them "Ara" takes the whole width. Both leave with the answer.
- At the end, 24 below, the last sentence of PLAY.md 5.5 as `caption`, on the page of somebody else too.
- Big-button mode: the same page without "+" and without the others.
- **Left out**: pictures and colours of pills, a strip of days, a ring for the day, the number of tablets.

The title is the first line that is true:

| State | Title and line, tr | en |
|---|---|---|
| a dose is due | İlaç zamanı | Time for your medicine |
| missed, still open | 14:00 ilacı bekliyor | Your 14:00 dose is waiting |
| more to come today | Sıradaki 22:00 | Next at 22:00 |
| done | Bugünlük tamam | Done for today |
| somebody else, missed | {name} / 21:00 ilacı alınmamış görünüyor | {name} / The 21:00 dose may have been missed |
| somebody else | {name} / 13:00 alındı, sıradaki 21:00 | {name} / 13:00 taken, next at 21:00 |

### `health/meds-empty`

`FbEmpty` with the picture `meds`, one button. Only when there is nobody to look after either; otherwise the rows of the others stand here, with "İlaç ekle" at the lower edge.

### `health/add`: a name and one tap

- **What you add is the title of the page.** Its name is typed where the title will stand and in its size: `title`, no box, 4 above and 20 below, cursor 2 x 28 in `rain`, hint "İlacın adı" ("Name of the medicine") in `inkSoft`. The keyboard is open from the start. `plan/event` works the same way.
- The line says for whom, when it is not for me. It follows from the page where the plus stood.
- **Times are chips**, several can be chosen: first those at which this person already takes something, then 09:00, 13:00 and 21:00, last "Başka saat" with wheels. A time found there becomes a chip of its own.
- Rows with icons (words at 60) have no arrow: they open a sheet and come back with a value. Dose and days have one from the start. The box does not: "Kutuda kaç tane var?" in `inkSoft`; once filled in, how long it lasts stands below. Behind the dose: number, kind, "Aç karnına" or "Tok karnına". Behind the days: every day, certain days, every so many days, the last day.
- The button is pale until there is a name and a time.
- Opened again for a change: "Kaydet"; the sheet of the box has "Kutu yenilendi"; "İlacı bitir" stands quiet below the rows.

### `health/amount`, `health/days`, `health/box`: the sheets behind a medicine

- **How much**: a small number is tapped (bar of 56 on `ground`, minus and plus at its ends, the number as `title`), a large one is typed. The kinds stand in one row that runs off the edge, the chosen one in the middle; below them "Aç karnına" and "Tok karnına", neither is needed.
- **Days**: one of three with a radio. Under "Belirli günler" the seven days as circles of 40 from margin to margin, beginning with the first day of the week, chosen ones `action`; under "Birkaç günde bir" the bar with the number. Below, "İlk gün" and "Son gün" with their values.
- **Box**: the digits are open at once, the unit stands at the end of the field.
- Several medicines at one time, opened: every line has "Aldım" as an outline, because none of them is more important than the others.

### `health/week`: what went differently

- Seven days, today last and in 600. One line of 40 for every time, the name of the medicine above, 16 between medicines. Columns are (320 - 56 + 8) / 7 wide, so that the last one ends on the margin with its ink.

| Dose | Sign | tr | en |
|---|---|---|---|
| taken | tick 18, `inkSoft` | Alındı | Taken |
| more than 30 min late | clock 18, `inkSoft` | Geç alındı | Taken late |
| skipped on purpose | dash 12 x 2, `inkSoft` | Atlandı | Skipped |
| missed | ring 16, 2 wide, `warn` | İşaretlenmedi | Not marked |
| still ahead | dot 5, `inkSoft` 45 % | | |
| not planned | nothing | | |

- Every sign has its own shape. Only the missed dose has a colour, and it is also the only empty ring, so nobody has to tell red from green.
- **There is no key.** What stands out is listed 22 below the grid, newest first: the sign on the margin, the word on the second line, then day, time and medicine; for a late dose the time it was really taken. Whoever has read it knows the signs. If all went well there is only the grid.
- Tapping a sign opens the dose; whoever may edit can correct it there. Below stands who marked it, or, when it fell away after a journey, why: "Saat farkı yüzünden bu dozu hatırlatmadık, iki doz birbirine çok yakın olurdu. Emin değilsen doktora ya da eczacıya sor." (We gave no reminder for this dose because of the time difference: two doses would have been too close together. If in doubt, ask a doctor or pharmacist.) Swiping goes back week by week.
- Line: "Son 7 günde hepsi alındı", "Son 7 günde 1 doz alınmamış görünüyor" (All taken, 1 dose may have been missed in the last 7 days). Never a percentage.
- Large text: the names of the days grow to 15 at most, the signs stay, the list below grows as usual.

### `health/card`: exactly what a stranger reads

- Above the one choice, below it on the white sheet **the card itself**. No form and no preview: what is changed here is what the locked phone shows, in the same words and the same order.
- Sheet: radius 28, 12 below the switch, hairline around it, down to the lower edge, scrolls with the page. Head: face of 44, name `heading`, age `caption`, the blood group as `title` at the end, because it is looked for first. Facts: what it is in `caption`, below it the value in `heading`, 10 above and below, hairlines from 20. Contacts: rows with a face, hairlines from 76.
- Every line can be tapped and opens a sheet with its field. What is empty is a quiet row here ("Kan grubu ekle", "Add your blood group") and does not exist for the stranger.
- Behind "İlaçlar": "İlaçlar kartta görünsün" (Show medicines on the card). The names come from the plan.
- Switched on, two lines: who reads it, and that the permanent notification of Fambrella is not on the lock screen meanwhile, because Android writes out only one thing there: "Açıkken Fambrella’nın bağlantı bildirimi orada görünmez" (While this is on, Fambrella’s connection notice isn’t shown there).
- Switched off, the card stays. The line then says who still sees it: "Yalnızca sen, yöneticiler ve bakıcılar görür" (Only you, admins and caregivers see it).
- The icon in the bar shares or prints the card as a picture.
- At the very end the last sentence of PLAY.md 5.5; it is not on the locked phone.

## f-plan

### `plan/month`: what is on that day, and what comes after it

- **The month is the title**, the arrows (20 in 48) stand on its line. Swiping turns the month. In another month a quiet "Bugün" / "Today" stands in the bar before the "+", because nobody finds a title that can be tapped. "+" adds on the chosen day.
- Grid: 6 at the sides, so that the names of the days begin and end on the margin. A day is 48 high, its circle 40. Digits stand 3 above the middle; the marks (6, 2 apart) stand 27 below the top of the circle and so inside it. A circle without marks has its digits in the middle.
- **Marks**: one per person in their tint, in the order of the family, three at most. What is for everybody is one dot in `ink`. On the chosen day they are `onSun`.
- Yellow is the chosen day, the ring (1.5) is today. On opening today is chosen and there is only the yellow circle.
- What is over is `inkSoft`, what lies ahead is `ink`. The last week is always whole, with the first days of the next month: on the 30th that is what one wants to see.
- **Below, the agenda goes on**: the chosen day, then the next days that have something, each with a `heading` (20 above the first, 24 above the others) and entries as in Bugün. So there is no switch between month and list. Empty day: "Bu gün boş" (Nothing on this day) in `inkSoft`.
- Large text: the circle grows to 48, the day to 56.
- **Left out**: week and day view, bars in the cells, numbers of weeks.

### `plan/event`: a title and a time are enough

- The title is typed as in `health/add`, hint "Ne var?" ("What is it?").
- When: three chips with the chosen day, the next full hour, "1 saat". The day opens the month, the time its wheels, the length a sheet of chips ("1 saat 30 dakika" written out) with "Bütün gün" and the row "Bitiş" for everything else; for a whole day the chip of the time is gone and the last one says "Bütün gün" or "3 gün".
- Who: 28 below, faces of 44 from margin to margin in the order of the family, me last. Chosen ones in full colour with a tick, the others pale, as in `sos/siren`. At the start only I am chosen. More than six run off, and the edge of the screen goes through the middle of a face, never past a sliver of it.
- **Somebody whose Fambrella is off** can be chosen all the same, the appointment is theirs. Below the faces a row as in `safety/timer-start-app-off`: "Nermin hatırlatma alamaz" / "Nermin won’t be reminded", "Fambrella telefonunda kapalı", at the end the telephone. More than two are one quiet sentence: "Zeynep, Can ve 2 kişi daha hatırlatma alamaz: Fambrella telefonlarında kapalı." Nothing for a birthday of theirs and for what is over. "Yakınları da bilsin" names only those who hear of it.
- Whoever may only look sees the faces of those who take part; a tap on one opens the page of that person, because one letter says little.
- Then place, reminder, repeat, note, as rows without arrows. What has a value is `ink`, what has none is its name in `inkSoft`. If an elder takes part, the sheet of the reminder also has "Yakınları da bilsin" (Tell close contacts too).
- The kind is not asked: with a time it is an appointment, a whole day every year is a birthday.
- Opened again: "Kaydet", and for a repeated event the question "Yalnızca bu", "Bu ve sonrakiler", "Hepsi".

### `plan/shopping`, `plan/shopping-empty`: as fast as paper

- Type, enter, type, enter: the field keeps the keyboard, the list grows above it. A hairline stands over the field when the list continues below it.
- **The amount stands behind the word**, 8 apart, in `inkSoft`, as one writes it, not in a column at the end. The eye has no way to travel and the end is free for a face. "2 kg elma" and "Süt x2" become "Elma 2 kg" and "Süt 2".
- The whole row (56) ticks. The circle turns `safe` at once; the ticked rows sink together 2 s after the last tick (250 ms), so that nothing moves under a thumb that is still ticking.
- **Sepette**: rows of 48 without lines, a tick of 20 instead of the circle, everything `inkSoft`, last one first. Tapping brings a row back. Below the basket a quiet "Sepeti boşalt" / "Empty the basket", the words at 60. "Listeden çıkarıldı · Geri al" stands above the field, so that one can go on writing.
- **"Kemal alışverişte"** appears by itself when somebody else has ticked two things within ten minutes, and goes ten minutes after the last one. Nobody has to announce it, and nobody is notified.
- A face stands at the end only when somebody took that thing on.
- Suggestions are chips over the field, 8 apart, running off the edge: in an empty list the four things this family buys most, while typing whatever fits.
- `sos/silent` **is** this page. Whatever changes here has to change there, or the silent SOS gives itself away.

### `plan/todo`: who does what, until when

- The day is the title of a group and not a word in every row: "Bugün", "Yarın", "4 Ocak Pazartesi", "Bir ara" (Some time) for what has no date. What is overdue stands first in "Bugün" with its day in `warn` below. A list without any date has no titles. The first title stands 4 below the title of the page, the others 32.
- The face says who does it. Nobody yet: "Kim?" (Who?) in `caption`, 48 to touch, opens the faces.
- While typing, the days and the people are chips over the field ("Bugün", "Yarın", "Başka gün", then the faces with their names): one tap each, and both may stay unanswered.
- Ticked tasks sink as in the shopping list into one closed line at the end: "3 görev bitti" (3 done).
- What is due today also stands in Bugün; a tick counts in both.
- **Written for somebody whose Fambrella is off**: the chip with the face stays as it is, because a pale face means "not chosen" everywhere. The toast after adding the line says it, "Kemal haber alamaz: Fambrella telefonunda kapalı" / "Kemal won’t be told: Fambrella is off on their phone", once per person as long as the list is open.

### `plan/task`, `plan/item`: one line of a list, opened

- Holding a row opens it, for a task also a tap on the face or on "Kim?". The words stand in the size of a title and are changed by tapping them, only then the keyboard comes. A thing to buy stands there with its amount as one writes it ("Kuruyemiş 500 g"), there is no second field.
- A task has its days in one row: "Bugün", "Yarın", "Başka gün", "Bir ara". A thing to buy has no day.
- Who: the faces of 44 from margin to margin, one at most; tapping the chosen one again means nobody.
- Chosen, but Fambrella is off on their phone: the same row as in `plan/event`, "Kemal haber alamaz" / "Kemal won’t be told".
- "Kaydet", below it "Listeden çıkar" in `sosText`, with "Geri al" in the toast.
- **Left out**: labels above the fields ("Ne?", "Kim?", "Ne zaman?"), chips with names, "Fark etmez".

### All lists

One row per list: icon, name, the first three things that are open, how many at the end. Empty: `FbEmpty` with the picture `lists` and "Yeni liste" at the lower edge as on every empty page; then there is no "+" above. The button of an empty page always stands there, only "Tekrar dene" stands in the middle, because it belongs to the message.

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
- Same bubbles, but nobody has to be named: they start at 20, and the time stands below, on both sides alike. Below the name stands where the person is, in the words of the map ("Okul, 5 saattir"), nothing if the location is off. The phone calls.
- **Their Fambrella is off**: the pale face with the pause sign and "Fambrella telefonunda kapalı, 2 gündür". One can write, but the words stay "Gönderildi" until they have opened the app again.
- States in words, last own message only: "Gönderiliyor", "İletildi", "Okundu". **Without internet** the line is `ink` with a clock, "İnternet gelince gider"; after 24 hours "Gönderilemedi. **Yeniden dene**". No red.
- As soon as something is typed, the quick replies go and the microphone becomes the arrow.
- Blocked by me: instead of the field one line "Kemal engelli" and "Engeli kaldır" (dense). For the other one, as after somebody left: "Bu konuşmaya artık yazılamıyor."

### `chat/record`: while the finger is down
The talk fades to 32 %, the microphone grows to 84 and is **the one lit thing**. Time as `heading`, the waveform of the real voice next to it, below it "Vazgeçmek için kaydır" with an arrow to the start side. Let go: sent. Slide up to the lock (a white disc of 44, 12 above): hands free, the lock becomes a stop, "Gönder" and "Sil" appear. At 1:50 the time turns to `warn`, at 2:00 it sends itself. Too short (below 1 s): "Konuşurken basılı tut". Playing: 1x, 1.5x, 2x by tapping the length.
- **Cut off** (a call, another app, the page left): it is not sent and not lost. "Kayıt burada kesildi" with "Gönder" and "Sil" stands in the place of the field, also after Android has closed the app, for seven days.
- **Microphone refused**: a sheet "Sesli mesaj için mikrofon gerekir", "Ayarı aç" leads to Android's page of the app and "Kapat" back to the field. Whoever comes back with the permission reads that it can be held now.

### `chat/first`
The empty talk: picture `chat`, "Hepimiz buradayız" / "We are all here", the quick replies ready to tap. Somebody of 13 to 17 also reads, once and only here: "Aile dışından kimseye adresini ya da fotoğrafını gönderme. Rahatsız eden mesajı basılı tut, bize bildir."

### `chat/message`, `chat/report`, `chat/report-danger`, `chat/block`
- Holding a message opens a sheet that repeats it, then "Kopyala" and "Bildir"; for an own one "Kopyala" and "Herkesten sil".
- **Report**, the same sheet for a message, a photo ("Bu fotoğrafta ne var?") and a person ("Ne oldu?"): nothing is chosen beforehand, and the button is off until something is. The promise stands on top: "Yalnızca bize gelir. Kimin gönderdiğini söylemeyiz." With "Başka bir şey" a field "Kısaca anlat" opens, and the button waits for it. Afterwards a short message, "Teşekkürler, bakacağız", and nothing else in the app shows that there was a report.
- **"Biri tehlikede"** first leads to a sheet that says "Bunu hemen kimse okumaz" / "Nobody reads this right away". The one red button calls the emergency number of the country, "Yine de bildir" goes on.
- **Block** says what stays: "Özelden ikiniz de yazamazsınız. SOS, siren ve konum olduğu gibi kalır." No red, it can be undone at any time.
- Every sheet that asks something has its question as `title` (26/32), not as `heading`: the same words, the same place as on a page.

## Outside the app

### `outside/widgets`, `outside/widgets-dark`, `outside/widgets-states`, `outside/widgets-signed-out`: is everybody where they should be

- **Aile** (276 to 349 x 208): the umbrella hangs on the wallpaper itself, without a card. Every word stands in the ink, so any photo may be behind it. Radius 28 above, panels to 134, arches as at home, the lit panel 8 lower, faces of 48 at 14 from the top. The seams end at 66, above the words: names of places are long, and no word may run into a line.
- **The place stands where home has the name.** Who it is one knows by the face, where they are is why one looks. A screen reader says the name.
- **Who is together shares one word**, centred below their faces, and stands side by side. If all are at one place the second line is "Hepiniz birlikte" (All of you together).
- First line `label` at 70, second line `caption` at 72 %: since when, short ("14 sa", "8 dk", "az önce"). Trouble takes the second line, "Pil %9" in #FFB964. Panels in trouble come first.
- An arrival lights its panel for 10 minutes and keeps its own words that long, even beside somebody at the same place.
- A place of two words takes both lines and gives up the time. One long word goes down to 13, only then it ends in dots.
- Data older than 15 minutes: the times give way to one line for all, "12:45 itibarıyla" (As of 12:45).
- 10 below the lit panel: "İyiyim" (56, radius 28, `card` with a hairline, so that it holds on a white wallpaper too) and SOS (56). A question lights the panel of whoever asks and replaces both by its answers. "İyiyim" turns into "Gönderildi" (Sent) for 4 s; the app does not open.
- **SOS** and **İyiyim** (2 x 2): discs of the same size, as large as the place allows, here 152. SOS never starts by a tap, it opens the hold page.
- **Signed out**: four empty rings (48, 1.5, `onCanopy` 40 %) and "Ailen burada görünür" / "Your family appears here"; the pill is "Giriş yap" / "Sign in". An SOS would reach nobody, so both red circles become a handset with the emergency number and open the dialler.
- With the protection stopped the panels stay and the line for all is "Koruma kapalı" / "Protection is off". The family widget is offered for the home screen only, never for the lock screen.
- Large text: the words grow to 1.15, after that there are fewer people.
- **Left out**: the name of the app, its logo, names, a refresh button.

### `outside/notifications`: the lock screen

Android draws the frame, shows the time and opens only the first one by itself. So every title says enough alone.

| What | Title, line and buttons, tr | en | Face |
|---|---|---|---|
| dose | **Tansiyon ilacı** / 1 tablet / Aldım, 10 dk ertele, Atla | **Blood pressure tablet** / 1 tablet / Taken, In 10 min, Skip | |
| question | **Nasılsın?** / Ayşe soruyor / İyiyim, Yardım lazım | **How are you?** / Ayşe is asking / I’m OK, I need help | who asks |
| arrival | **Can okulda** | **Can is at school** | who arrived |
| message, group | **Bizimkiler** / Zeynep: Anneanne, mantı var mı? / Yanıtla | **Bizimkiler** / Zeynep: Grandma, is there mantı? / Reply | who writes |
| message, private | **Zeynep** / the text / Yanıtla | **Zeynep** / the text / Reply | who writes |
| Android ended the app | **Koruma durduruldu** / Yeniden açılsın mı? / Aç | **Protection has stopped** / Switch it on again? / Switch on | |
| location shared | **Konumunu 5 kişi görebilir** | **5 people can see where you are** | |
| health card | **Sağlık kartı** / Acil durumda dokun | **Health card** / Tap in an emergency | |

- **States, not events**: "Can okulda" is still true when it is read an hour later. A place with its own name follows home: "Can" / "Spor salonu".
- Never the name of the app, never "Yeni mesaj", no emoji, no exclamation mark.
- The first button is what is nearly always true. After an answer the notification says it ("Aldım, 09:02") for 4 s and goes.
- The last two are silent and permanent. Tapping the location opens who sees it.
- The one about the location stands on the lock screen for everybody to read, so it names the number of people and nobody by name. It may stand higher than in the picture: Android does not show a channel of low importance on a locked phone at all, so both channels have the normal importance, without a sound.
- One exception: if the protection was stopped before a silent SOS, this notice stays off the lock screen until the person opens the app. Whoever holds the phone must not learn from it that something is running again.

### `outside/health-card`: what a stranger reads

- Always #0B1220 with white, whatever the theme. It does not blind at night and has the highest contrast by day.
- One page: name and age, the blood group at the other end (`display`); allergy and condition (34/40), medicines (19/26), 20 above each. Then the person's own sentence (22/28) directly above the people one can call. The facts and their order are those of `health/card`.
- What it is stands above the value (16/22, #A3ADC4): "Arı sokması" read alone sounds like what has just happened.
- The own sentence has no label, it speaks to whoever is reading.
- **No disc with a letter**: an "A" beside "A Rh+" reads like a blood group. A photo, if there is one, stands before the name with 64, because it shows whose phone this is.
- Buttons of 72: up to three contacts in the person's order, the relation at the end as it was written; last and red the emergency number of the country the phone is in. All open the dialler.
- If it is more than a page, the facts scroll and the buttons stay. A value of several lines goes down to 26/32.
- Labels in the language of the country the phone is in, otherwise English. Values stay as they were written.
- Without `FB_HEALTH` only the name and the contacts.
