# The eight pictures

For *Grow users > Store presence > Store listings*, phone, in seven languages. They are photographs of the finished app, taken by the app team. The names under "Page" are those of [`docs/SCREENS.md`](../../docs/SCREENS.md).

Headlines, alternative texts and the names and words **in** the pictures come from `store/listing/<language>/pictures.json`. This page says what each picture shows and why.

| | Picture | Page | What is on it | Why it stands there |
|---|---|---|---|---|
| 1 | `map` | `map/everybody`: home, nobody lit | The canopy with everybody, all six faces on the map, below it a line per person: Mia is at the library, Tom is on the move | What the app is, at one glance. Google wants to see the map in a picture of an app with location in the background |
| 2 | `sos` | `sos/rest` | The red button, the family above it as an umbrella, below it "Silent SOS" and "Emergency call" | The strongest reason to install it |
| 3 | `coming` | `sos/received` | Mia needs help, her panel is red, "I'm coming" and "Call", Kate is 4 minutes away | What the others see. Together with 2 it is the whole story |
| 4 | `sharing` | `map/sharing` | "3 people see you": two precise, one approximate. One is off, and one has switched off their own | The answer to the question everybody has after picture 1, reviewers too |
| 5 | `question` | `safety/question` | "How are you?" from Kate and both answers. Take it at once: after five minutes the page says "Are you OK?" | Everyday life, not only emergencies |
| 6 | `place` | `places/place` | The library as a circle with Mia in it, below it "Tell me" with ticks under "Arrives" and "Leaves" | What people use every day |
| 7 | `chat` | `chat/family` | Five messages about supper, one voice message, the quick replies | Shows that it is a family's app and not a machine for watching |
| 8 | `simple` | `daily/simple` | Four tiles: I'm OK, Call, Messages, Get help | For parents and grandparents |

In search results people see the first three, so these three must tell the story alone.

## Headlines

| | tr | en | fr | de | es | pt | ar |
|---|---|---|---|---|---|---|---|
| 1 | Bütün aile tek haritada | The whole family on one map | Toute la famille sur la carte | Die ganze Familie auf einer Karte | Toda la familia<br>en un mismo mapa | A família toda no mesmo mapa | العائلة كلها على خريطة واحدة |
| 2 | 2 saniye basılı tut, bütün ailen duysun | Hold for 2 seconds to alert your family | Appuyez 2 secondes pour alerter la famille | 2 Sekunden drücken: SOS an die Familie | Mantén el dedo<br>y tu familia lo sabe | Segure por 2 segundos e avise a família | ضغطة لثانيتين تنبّه عائلتك |
| 3 | Kim yardım istiyor,<br>kim yolda | Who needs help,<br>and who’s on the way | Qui a besoin d’aide, qui est en route | Wer Hilfe braucht<br>und wer schon kommt | Quién pide ayuda<br>y quién va en camino | Quem pede ajuda, quem está a caminho | من يطلب المساعدة، ومن في الطريق |
| 4 | Konumunu kim görsün,<br>sen seç | You choose who sees you | Vous choisissez qui vous voit | Du bestimmst, wer dich sieht | Tú eliges quién te ve | Você escolhe quem vê você | من يرى موقعك؟ القرار لك |
| 5 | “Nasılsın?” “İyiyim.”<br>Tek dokunuş yeter | “How are you?”<br>One tap: “I’m OK” | « Ça va ? »<br>Répondez d’un geste | „Alles gut?“<br>Ein Fingertipp genügt | “Estoy bien”<br>con un solo toque | “Tudo bem?”<br>Um toque: “Estou bem” | «كيف حالك؟» بلمسة، و«أنا بخير» بلمسة |
| 6 | “Vardım” yazmana<br>gerek kalmaz | “I’m here” without<br>having to write it | « J’y suis »<br>sans rien écrire | „Bin da“,<br>ganz ohne Tippen | “Ya estoy aquí”,<br>sin tener que escribirlo | “Cheguei”,<br>sem precisar escrever | «وصلتُ»<br>بلا رسالة ولا اتصال |
| 7 | Ailenin kendi sohbeti | A chat just for your family | Une discussion<br>rien que pour la famille | Ein Chat<br>nur für deine Familie | Un chat solo para tu familia | Uma conversa só da família | محادثة لعائلتك وحدها |
| 8 | İsteyene<br>birkaç büyük düğme | A few big buttons, if you prefer | De grands boutons, si vous préférez | Auf Wunsch<br>nur ein paar große Knöpfe | Pocos botones<br>y bien grandes, si quieres | Botões grandes, para quem preferir | بضعة أزرار كبيرة لمن يريد |

A copy of `pictures.json`; `node store/tool/listing.mjs check` says when the two differ. At most 42 characters and two lines, no advertising words. All 56 have been set once with placeholder pictures: none needs a third line.

## What has to be right

- **Invented people only**, everybody 13 or older, faces with letters, no photographs. Mia, who stands on the pages 3 and 6, is an adult daughter of 19 and never a child: a map that follows a child reads like the watching of children.
- **Nothing about health**: no medicines, health card, mood, doctor or dentist, in the chat and the calendar either. The first version declares that it has no health features. In picture 8 the tile "My medicines" is missing because the build is without health, not because somebody painted it over.
- **No real address, number or e-mail**, no other brand, no price, nothing about the subscription or the seven free days: Google shows the price itself and advises against such words in pictures. The accounts in the pictures have a licence, so that no notice about it stands on a page.
- **What the picture shows, the app does.** Words on the buttons, the headline and the alternative text say the same thing. When a button gets another name, the three change together.
- The map shows a public area in a country where the app is offered and where our map has every street (`DETAIL_COUNTRIES` of the service `tiles`: the European Union, Switzerland, Türkiye, Cyprus): Istanbul for tr, Dublin for en, Lyon for fr, Freiburg for de, Valencia for es, Porto for pt, Berlin with Arabic names for ar. "© OpenStreetMap" stays readable.
- The interface is in the language of the listing, Arabic from right to left. Light theme, letters in normal size.

## How to make them

1. Store build against a server on the PC (`APP_ENV=development`). The family comes from `node tool/sim/family.mjs`. **It has to learn this first:** today it is a Turkish family in Istanbul with two children. For the pictures it needs names, place and messages from `pictures.json`, the streets of the city above and an adult daughter.
2. Emulator in the shape of 9:16, so that the whole screen fits under the headline without being cut:
   `adb shell wm size 1080x1920` and `adb shell wm density 420`. Afterwards `adb shell wm size reset`, `adb shell wm density reset`.
3. A quiet status bar: `adb shell settings put global sysui_demo_allowed 1`, then the demo mode with 14:05 (picture 3: 21:42), full signal, no notifications.
4. `adb exec-out screencap -p` into `<folder>/<language>/<picture>.png`.
5. `node store/tool/pictures.mjs <folder>` puts headline and screen together, 1080 x 1920 without transparency, and makes `sheet.png` with everything at a glance. Nothing of it goes into the repository.
6. Look at every picture once in its real size. Then upload them in this order, with the alternative texts.

## Later

- **With health features** (`FB_HEALTH=true`) `daily/today` with medicine, appointment and errand can take the place of picture 7. New headline, new alternative text.
- **The safety timer** (`safety/timer`) is the first one to try if a picture is to be exchanged.
- **Watch**, only when the watch app is submitted: one to eight square pictures of at least 384 x 384 from the emulator, without a frame, words or transparency. First the people, then SOS, then the question.
- **Tablets**: none. The app works there, but it is drawn for phones.
