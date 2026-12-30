# The closed test

Google asks this of personal accounts created after 13 November 2023: before an app may be published, **12 people** have to be opted in for **14 days without a break** ([Google's page](https://support.google.com/googleplay/android-developer/answer/14151465)). If the console offers *Production* at once, skip this file. Who leaves and comes back begins at day one. Google also looks at whether they really used the app. So: 15 to 20 adults, in at least four families, because half of our functions need two people.

**Names, addresses and phone numbers of testers never stand in this repository**, not even in an issue.

## 1. The free week is shorter than the test

After seven days everything but SOS stops, so on day 8 the testers would sit in front of the page that sells. A test card does not help them: a year bought with it lasts 30 minutes, renews six times at most, and our server in production does not count it. **Before the test begins the server gets two settings** (service `api` on Railway, "A longer test" in `docs/api/core.md`):

- [ ] `LICENCE_OPEN_UNTIL`: the day on which we expect to publish, at most 60 days ahead, for example `2027-02-15`. The seven free days of everybody who is there by then begin on that day, and the app shows the right date from the first minute. If it takes longer, set a later day in time; everybody gets it.
- [ ] `LICENCE_TEST_PURCHASES=true`: purchases with test cards count, so that day 12 works. After half an hour, or three and a half when it renews itself, the free days go on.

The server says in its log at every start that they are on. **Both go on the day of publication.** From then on whoever is new has seven days and pays with real money. A tester keeps the last free day that the app has shown, reads two messages before it, and is then treated like everybody else; the last message below says so.

## 2. Set up the track

*Test and release > Testing > Closed testing > Manage track.*

1. **Countries / regions**: the countries of all testers. What counts is the country of their Google Play account, not where they are.
2. **Testers**: an e-mail list called `Closed test` with the addresses they use on Google Play. Feedback address: `support@fambrella.online`.
3. Put the same list into *License testing* ([subscription.md](subscription.md) 5), otherwise the test purchase costs them real money.
4. **Create new release**, add the bundle from the internal test, notes from [6](#6-notes-for-a-test-version).
5. *Publishing overview > Send for review*. Send nothing else while it runs: later changes wait under *Changes not yet sent for review*.
6. When the release is *Published*, copy the opt-in link and open it once ourselves. It can take some hours until it works.

Whoever is in the **internal** test cannot join. They have to leave it first, on the page of its own link.

## 3. Messages to the testers

The owner sends them, because the testers know the owner and not us. The first one, which asks for help, can go out today; it stands in [`../YAYIN-LISTESI.md`](../YAYIN-LISTESI.md#deneyecek-kişilere) in Turkish and English. We put link, date and list into the others before handing them over.

**It begins**

> Fambrella hazır.
> 1) Bu bağlantıyı Google Play’deki hesabınla aç ve oradaki düğmeyle teste katıl: [bağlantı]
> 2) Aynı sayfadan uygulamayı indir.
> 3) [tarih] gününe kadar testten çıkma, yoksa 14 gün baştan başlar. Uygulama da telefonunda kalsın.
>
> Her gün için küçük bir görev var: [liste]. Test boyunca her şey ücretsiz. Garip bir şey görürsen ekran görüntüsüyle support@fambrella.online adresine yaz. Gerçek bir acil durumda uygulamayı bekleme, 112’yi ara.

> Fambrella is ready.
> 1) Open this link with your Google Play account and tap “Become a tester”: [link]
> 2) Install the app from the same page.
> 3) Please don’t leave the test before [date], or the 14 days start again. Keep the app on your phone too.
>
> There’s one small thing to try each day: [list]. Everything is free during the test. If something looks wrong, send a screenshot to support@fambrella.online. In a real emergency, don’t wait for the app. Call 112 or your local emergency number.

**Halfway**

> Yarısı bitti, teşekkürler! Lütfen [tarih] gününe kadar testte kal. Bugüne kadar en çok ne işine yaradı, ne canını sıktı? İki cümle yeter.

> We’re halfway there. Thank you! Please stay in the test until [date]. What has been most useful so far, and what annoyed you? Two sentences are enough.

**Done**

> 14 gün doldu, çok teşekkürler! Google şimdi uygulamayı inceleyecek, yayına kadar birkaç hafta geçebilir. O zamana kadar testten çıkmazsan iyi olur. Uygulama yayınlanınca test biter. Ücretsiz son günün Ayarlar’da, “Abonelik” satırında yazıyor. Ondan sonra kullanmaya devam etmek istersen herkes gibi yıllık abonelik gerekir, istemezsen bir şey yapman gerekmez.

> The 14 days are over, thank you so much! Google will now review the app, so it can take a few weeks until it’s published. It would help if you stayed in the test until then. The test ends when the app is published. Your last free day is in “Settings”, next to “Subscription”. If you’d like to keep using it after that, you’ll need a yearly subscription like everyone else. If not, there’s nothing you have to do.

## 4. One thing a day

| Day | Türkçe | English |
|---|---|---|
| 1 | Aileni kur ve birini davet et ya da sana gelen daveti kabul et | Create your family and invite someone, or accept the invite you got |
| 2 | Konumunu kimin göreceğini seç, haritaya bak | Choose who sees you, then look at the map |
| 3 | SOS’u dene: alıştırmada kimseye haber gitmez | Practise an SOS: nobody is told |
| 4 | Önce haber ver, sonra ailenden birine telefonu sessizdeyken siren çal | Tell someone first, then sound a siren on their silent phone |
| 5 | Birine “Nasılsın?” diye sor | Ask someone “How are you?” |
| 6 | Ev ve iş gibi iki yer ekle | Add two places, such as home and work |
| 7 | Sohbete bir yazı ve bir sesli mesaj gönder | Send a text and a voice message in the chat |
| 8 | Eve dönerken güvenlik sayacını kur, varınca “İyiyim” de | Set the safety timer on your way home, and tap “I’m OK” when you arrive |
| 9 | Birlikte bir alışveriş listesi yapın | Make a shopping list together |
| 10 | Takvime bir randevu ekle | Add an appointment to the calendar |
| 11 | Önce herkese haber ver, sonra gerçek bir SOS başlat ve bitir | Tell everyone first, then start a real SOS and end it |
| 12 | Aboneliği test kartıyla “satın al”, para çekilmez. Test kartı görünmüyorsa dur ve bize yaz | “Buy” the subscription with the test card. You won’t be charged. No test card? Stop and tell us |
| 13 | Büyük butonlu modu aç, bir gün öyle kullan | Turn on big-button mode and use it for a day |
| 14 | İki cümle yaz: En çok neyi beğendin, ne eksik? | Send us two sentences: what you like best and what’s missing |

## 5. While it runs

- **Every day**: are at least 12 opted in? (*Closed testing > Testers*, and the Dashboard.) If the number falls below 12, invite more at once.
- **Every report** becomes an issue on GitHub with the label `closed test`: date, version, phone model, Android version, what happened. No names. The answers in 7 are written from these issues.
- **At least one better version** during the 14 days, with notes that say what the testers brought about. It goes through a review too, so send it by day 9.
- *Test and release > Testing > Pre-launch report* and *Android vitals*: no crash may stay open.

## 6. Notes for a test version

One block for all languages, in the form the console takes. At most 500 characters per language.

```text max=1000
<tr-TR>
İlk test sürümü. En çok şunları merak ediyoruz: Giriş kolay mı, konum doğru mu, siren sessiz telefonda çalıyor mu? Bize yaz: support@fambrella.online
</tr-TR>
<en-US>
First test version. What we want to know most: Is signing in easy, is the location right, does the siren ring on a silent phone? Write to us: support@fambrella.online
</en-US>
```

## 7. Apply for production

*Dashboard > Apply for production*, three pages. Whoever leaves a page without *Next* loses what they typed. The answer comes by e-mail to the owner of the account, usually within 7 days.

**Fill the gaps from the issues and the console, and take out what was not so.** Google knows itself how many testers were opted in and how much they used the app.

| Question | Answer |
|---|---|
| How easy was it to find testers? | as it was |
| Installs in the first year | the lowest range |

**What the testers did**

```text max=500
[N] adults from [N] families used Fambrella in daily life for [N] days, on [N] phone models with Android [N] to [N]. We suggested one function a day: invitations, live location, places, SOS, siren, check-in, safety timer, chat, calendar, lists and the test purchase. [N] of them also tried trips, silent SOS, crash detection and the inactivity check. Nobody used [FUNCTION]. Location sharing and the chat were used most, [FUNCTION] least.
```

**Did they use it as real users would?**

```text max=500
Yes. The testers were real families who invited each other and shared their location in everyday life. Three differences: sirens and SOS were set off on purpose and announced beforehand, since nobody had an emergency. The app was free for the whole test and not only for the first 7 days. Purchases were made with test cards.
```

**Feedback, and how we collected it**

```text max=500
By e-mail to our support address, in Google Play and in conversations. We kept every report with date, version and phone model: [N] in all, [N] of them faults. Most of them were about [TOPIC], [TOPIC] and [TOPIC]. After one week we asked everybody what was most useful and what annoyed them.
```

**For whom is the app?**

```text max=500
Families and other small groups who trust each other and want to know that everybody is well: parents and teenagers from 13, couples, adults who live apart. By our terms an adult creates the family; its admins invite the others. Whoever invites somebody aged 13 to 17 confirms to be the parent or guardian. It is not made for children under 13.
```

**What does it give them?**

```text max=500
One private place for the moments that count. See that somebody has arrived without calling. Ask "How are you?" and get the answer with one tap. Start an SOS that rings on the phones of the family, also in silent mode, and that goes out as a text message without internet. Everybody sees who can see them and can switch it off. There are no ads. After 7 free days each person needs a yearly subscription; SOS keeps working without it.
```

**What changed because of the test**

```text max=500
We published [N] test versions. Changed after reports of the testers: [CHANGE 1], [CHANGE 2] and [CHANGE 3]. We also corrected [N] faults, among them [FAULT]. Not changed yet: [WISH], because [REASON].
```

**Why it is ready**

```text max=500
All functions worked on [N] phone models. In the last test version alerts reached the other phones in [N] of [N] tries. No report about signing in, location, SOS or siren is open. Google's pre-launch report shows no crash, and in Android vitals the crash rate is [N] %. Support mail and reports are read every day.
```

**If Google wants more testing**, it names the reason: usually too few testers at the time of applying, or too little use. The 14 days then run again. Nobody should leave, and the daily list starts once more.
