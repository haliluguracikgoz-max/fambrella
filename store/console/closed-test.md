# The closed test

Before a new app of a personal account may be published, **12 people** have to be opted in for **14 days without a break** ([Google's page](https://support.google.com/googleplay/android-developer/answer/14151465)). Who leaves and comes back begins at day one. Google also looks at whether they really used the app. So: 15 to 20 adults, in at least four families, because half of our functions need two people.

**Names, addresses and phone numbers of testers never stand in this repository**, not even in an issue.

## 1. Set up the track

*Test and release > Testing > Closed testing > Manage track.*

1. **Countries / regions**: the countries of all testers. What counts is the country of their Google Play account, not where they are.
2. **Testers**: an e-mail list called `Closed test` with the addresses they use on Google Play. Feedback address: `support@fambrella.online`.
3. Put the same list into *License testing* ([subscription.md](subscription.md)), otherwise the test purchase costs them real money.
4. **Create new release**, add the bundle from the internal test, notes from [5](#5-notes-for-a-test-version).
5. *Publishing overview > Send for review*. Then change nothing until the answer is there: every change starts the review again.
6. When the release is *Published*, copy the opt-in link and open it once ourselves. It can take some hours until it works.

Whoever is in the **internal** test cannot join. They have to leave it first, on the page of its own link.

## 2. Messages to the testers

The first one can go out today, the others when it is time.

**Asking**

> Merhaba! Aileler için bir Android uygulaması hazırlıyorum, adı Fambrella. Google, yayınlamadan önce en az 12 kişinin onu 14 gün denemesini istiyor. Yardım eder misin? 18 yaşından büyük olman ve Android telefon kullanman yeterli. Günde iki üç dakikanı alır, para ödemezsin. Ailenden biri de katılırsa daha da iyi olur. Google Play’de kullandığın e-posta adresini ve hesabının hangi ülkede açıldığını yazar mısın? Adresini yalnızca Google’ın test listesine ekleyeceğim.

> Hi! I’m making an Android app for families called Fambrella. Before it can be published, Google wants at least 12 people to try it for 14 days. Would you help? You need to be over 18 and have an Android phone. It takes two or three minutes a day and costs nothing. It’s even better if somebody from your family joins too. Please send me the email address you use on Google Play and the country your account is registered in. I’ll only add it to Google’s list of testers.

**It begins**

> Fambrella hazır. 1) Bu bağlantıyı Google Play’deki hesabınla aç ve daveti kabul et: [bağlantı] 2) Aynı sayfadan uygulamayı indir. 3) [tarih] gününe kadar testten çıkma ve uygulamayı silme, yoksa 14 gün baştan başlar. Her gün için küçük bir deneme var: [liste]. Garip bir şey görürsen ekran görüntüsüyle support@fambrella.online adresine yaz. Gerçek bir acil durumda uygulamayı bekleme, 112’yi ara.

> Fambrella is ready. 1) Open this link with your Google Play account and accept the invitation: [link] 2) Install the app from the same page. 3) Please don’t leave the test or delete the app before [date], or the 14 days start again. There’s one small thing to try each day: [list]. If something looks wrong, send a screenshot to support@fambrella.online. In a real emergency don’t wait for the app, call 112.

**Halfway**

> Yarısı bitti, teşekkürler! Lütfen [tarih] gününe kadar testte kal. Bugüne kadar en çok ne işine yaradı, ne canını sıktı? İki cümle yeter.

> We’re halfway, thank you! Please stay in the test until [date]. What has been most useful so far, and what annoyed you? Two sentences are enough.

**Done**

> 14 gün doldu, çok teşekkürler! Google şimdi bir hafta kadar inceliyor. Uygulama yayınlanana kadar testten çıkmazsan iyi olur. Sonra da kullanmaya devam edebilirsin.

> The 14 days are over, thank you so much! Google now takes about a week to look at it. It would help if you stayed in the test until the app is published. You can keep using it afterwards.

## 3. One thing a day

| Day | Türkçe | English |
|---|---|---|
| 1 | Aileni kur, birini davet et | Create your family and invite someone |
| 2 | Konumunu kimin göreceğini seç, haritaya bak | Choose who sees you, then look at the map |
| 3 | SOS’u dene: alıştırmada kimseye haber gitmez | Practise the SOS: nobody is told |
| 4 | Haber ver, sonra telefonu sessizdeyken ailenden birine siren çaldır | Tell someone first, then sound a siren on their silent phone |
| 5 | Birine “Nasılsın?” diye sor | Ask someone “How are you?” |
| 6 | Ev ve iş gibi iki yer ekle | Add two places, such as home and work |
| 7 | Sohbete bir yazı ve bir sesli mesaj gönder | Send a text and a voice message in the chat |
| 8 | Eve dönerken güvenlik sayacını kur | Set the safety timer on your way home |
| 9 | Birlikte bir alışveriş listesi yapın | Make a shopping list together |
| 10 | Takvime bir randevu ekle | Add an appointment to the calendar |
| 11 | Haber ver, sonra gerçek bir SOS başlat ve bitir | Tell everyone first, then start a real SOS and end it |
| 12 | Fambrella Plus’ı “satın al”: test kartıyla, para çekilmez | “Buy” Fambrella Plus with a test card, nothing is charged |
| 13 | Büyük butonlu modu aç, bir gün öyle kullan | Switch to the big buttons for a day |
| 14 | Bize iki cümle yaz: en iyi şey, eksik şey | Write us two sentences: the best thing, the missing thing |

## 4. While it runs

- **Every day**: are at least 12 opted in? (*Closed testing > Testers*, and the Dashboard.) If the number falls below 12, invite more at once.
- **Every report** becomes an issue on GitHub with the label `closed test`: date, version, phone model, Android version, what happened. No names. The answers in 6 are written from these issues.
- **At least one better version** during the 14 days, with notes that say what the testers brought about. It goes through a review too, so send it by day 9.
- *Test and release > Testing > Pre-launch report* and *Android vitals*: no crash may stay open.

## 5. Notes for a test version

One block for all languages, in the form the console takes. At most 500 characters per language.

```text max=1000
<tr-TR>
İlk test sürümü. En çok şunları merak ediyoruz: Giriş kolay mı, konum doğru mu, siren sessiz telefonda çalıyor mu? Bize yaz: support@fambrella.online
</tr-TR>
<en-US>
First test version. What we want to know most: Is signing in easy, is the location right, does the siren ring on a silent phone? Write to us: support@fambrella.online
</en-US>
```

## 6. Apply for production

*Dashboard > Apply for production*, three pages. Whoever leaves a page without *Next* loses what they typed. The answer comes by e-mail to the owner of the account, usually within 7 days.

**Fill the gaps from the issues and the console, and take out what was not so.** Google compares the answers with what it has counted itself.

| Question | Answer |
|---|---|
| How easy was it to find testers? | as it was |
| Installs in the first year | the lowest range |

**What the testers did**

```text max=500
[N] adults from [N] families used Fambrella in daily life for [N] days, on [N] phone models with Android [N] to [N]. We suggested one function a day, so all of them were used: invitations, live location, places, SOS, siren, check-in, safety timer, chat, calendar, lists and the test purchase. Location sharing and the chat were used most, [FUNCTION] least.
```

**Did they use it as real users would?**

```text max=500
Yes. The testers were real families who invited each other and shared their location in everyday life. One difference: sirens and SOS were set off on purpose and announced beforehand, since nobody had an emergency. Purchases were made with test cards.
```

**Feedback, and how we collected it**

```text max=500
By e-mail to our support address, in Google Play and in conversations. We kept every report with date, version and phone model: [N] in all, [N] of them faults. Most of them were about [TOPIC], [TOPIC] and [TOPIC]. After one week we asked everybody what was most useful and what annoyed them.
```

**For whom is the app?**

```text max=500
Families and other small groups who trust each other and want to know that everybody is well: parents and teenagers from 13, couples, grown-up children whose parents live alone. An adult creates the family and invites the others. A parent or guardian agrees for members aged 13 to 17. It is not made for children under 13.
```

**What does it give them?**

```text max=500
One private place for the moments that count. See that somebody has arrived without calling. Ask "How are you?" and get the answer with one tap. Start an SOS that rings on the phones of the family even when they are silent, and that also goes out as a text message without internet. Everybody sees who can see them and can switch it off. There are no ads, and the safety functions cost nothing.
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
