# The app

Flutter 3.41.9, Android first. Read `docs/DESIGN.md` and `docs/SCREENS.md` for how it looks, `docs/api/` for what the server says. This page is about how to build a feature.

```
lib/core      machinery: ui, theme, l10n, api, outbox, live, map, native
lib/domain    what everybody shares: session, family, members, presence, shares, places, check-ins
lib/modules   how a feature plugs in: FeatureModule, Links, startSos, PersonQuickActions
lib/features  one folder per feature, nobody edits another one's
lib/app       start, router, tabs, menu
test/support  the whole app with a fake server, a fake phone and a fictional family
```

A feature imports `package:fambrella/modules/modules.dart` (and Flutter), nothing else from `core`, and never another feature. **`features/mood` is the example to copy**: a read with cache, writes with and without the outbox, a page, a part of "Bugün", tests and pictures.

## A feature

1. **`<name>_module.dart`** is the only thing the app knows. It already exists and is registered. Fill in what you need: `routes`, `menu`, `today`, `personActions`, `homeBanners`, `questionsAtHome`, `mapLayer`, `personSettings`, `overlay`, `hidesOverlay`, `onStart`, `onSignedOut`. Paths that others open are in `Links`. An id that no longer exists shows `FbGone`, never an error.
   Order of the round buttons of a person: Nasılsın? 10, Mesaj 20, Ara 30, Yol tarifi 40, Siren 50.
2. **`data/`** holds models with `fromJson` and providers.
   - Reading: `cachedRead` (`cachedReadBy` with an id). It answers from the cache first, works offline and reloads on the live messages in `refreshOn`; `patch` applies a message without asking again.
   - Writing what must not be lost (a message, a dose, "İyiyim", a mood): `ref.read(outboxProvider).add(…)`. It may wait for weeks: what says how things are now needs `lasts`, see `docs/ARCHITECTURE.md`. With `unsent:` in the read the change is on screen at once, also after a restart without internet.
   - What has to happen **now**, or not at all ("Yardım lazım", a siren, a question, a timer, a trip): `ref.read(apiProvider).sendNow('POST', path, body: …)`. One try, an answer within eight seconds, never the outbox. When it throws, say at once that it did not work and what else helps. The outbox refuses such writes.
   - "Nasılsın?" and "İyiyim" exist once, in `domain/checkins`: `questionToMeProvider`, `openQuestionProvider(memberId)`, `ref.read(checkinActionsProvider).sayOk(…)` and `.ask(…)`. `sayOk` answers whether our server has it already (false: it waits for the internet) and throws an `ApiError` when it was refused. The page for a question to several people is `Links.askEverybody`. "Yardım lazım" is `callForHelp(context, ref, checkinId)`, which turns into an SOS when the family cannot be told. Who hears first of somebody is `firstToHear(family, member)`, in the order of our server. In tests `app.server.checkins([checkinJson(…)])`.
   - Writing a setting: `notifier.change(next, send)`, which goes back by itself when the server refuses.
   - Today is `ref.watch(dayProvider)`, now is `clock.now()`, never `DateTime.now()`. That is the time of the server, also on a phone whose clock is wrong (`core/server_clock.dart`). In a test: `app.phoneIsOffBy`.
   - Native calls: `fbCoreProvider`, `fbAlertProvider`, `fbLocationProvider`, `fbWidgetProvider`. Wrap what may fail quietly in `quietly(…)`.
   - Rights: `family.canSee(member, Private.meds)`, `family.canEdit(member, Editable.safety)`, `family.rolesFor(member)`. Never compare roles yourself, and offer nothing the server would refuse.
   - What costs other phones battery goes on only while `ref.read(lastTouchProvider).isHere`.
3. **`ui/`** uses `core/ui`: `FbPage`, `FbGroup` with `FbRow`, `FbTimeRow` for everything with a time, `FbData` for loading, error, offline and empty. Colours, type and distances only from `context.colors`, `context.type`, `FbSpace`. Only `start` and `end`, never `left` and `right`.
   A row has no arrow. `arrow: true` only behind a line that reads as a mere statement ("Bugün"). One of several is an `FbChoiceRow` in a plain column, what something means is `FbPoints`, yes and no of the same weight are `FbAnswers`, a question on top of a page is `confirmFb` or an `FbSheet`.
   **No word is cut or broken, something else gives way.** Every title is an `FbTitle` (pages, sheets and messages do it by themselves): it shrinks when a word is wider than the line. `value` and faces go below the words of a row when the line is too short for both; a row of your own does that with `FbBeside(words: …, end: …)` instead of an `Expanded` with something beside it. Two buttons side by side are `FbTwoButtons`, days and lengths of time an `FbChipRow`, a picture on a page is an `FbPictureAbove`, names below faces come from `namesThatFit`. Never use `maxLines` with dots, except for text somebody else wrote.
   **What is drawn outside the box of its parent never feels a finger**: no `Positioned` with a height of 0, no `Transform.translate` or negative offset around something that can be tapped. Give it a box of its own size.
4. **Texts** go to `l10n/<name>_tr.arb` and `l10n/<name>_en.arb`, every key begins with the name of the feature. A key that no code uses turns `used_texts_test.dart` red: delete it in all seven languages. Then run `dart run tool/l10n.dart` and use `context.l10n.moodWeekTitle`. Times, durations, distances, percentages and lists of names come from `context.format`. Never glue sentences together, never put a suffix on a name. A number and its short word get a no-break space (U+00A0) by themselves, in texts and in `context.format`; in tests that import `support/app.dart`, `find.text('5 dk önce')` and `expect(words, '5 dk önce')` know that. What is dialled, typed or read out goes through `context.format.isolate`, or it turns around in Arabic; `FbRow`, `FbTimeRow` and `FbTextField` do it for what they show.

## Two pages with a rule

- `/consent/health` comes before the first medicine, health card or mood of a person: `if (!await ensureHealthConsent(context)) return;` opens it only when it is needed.
- `/location-disclosure` (`Links.locationDisclosure`) is the only place that calls `fix(Guard.location)` and `fix(Guard.backgroundLocation)`, because Google wants our own words directly before Android's question. Everybody else opens it: `await context.push<bool>(Links.locationDisclosure)`.

## The map

`FbMap` is the only map. On a phone it is `RealMap` over MapLibre, in tests `DrawnMap`, with the same items and the same camera. The streets come from our own service (`MAP_BASE`).

- Faces, places, circles and ways are part of the native map, so that they stick to the streets under a finger. The names of the map give way to them.
- **Nobody may vanish from the map.** There are graphics drivers that leave out every icon without a word, the software graphics of a virtual phone among them. So the first map after a start proves itself: `MapProof` puts a square where the faces are, below the picture for waiting, and `MapPixels.kt` looks for it on the screen. Not seen, or no answer: Flutter draws the faces above the map.
- A virtual phone needs `-gpu host` for names and faces of MapLibre itself. With `-gpu swiftshader_indirect` one sees the other way.
- When the map cannot load, `FbMapController.hasFailed` says so.

## What the check looks for

`dart run tool/check.dart` reads `lib/features` and `lib/modules` for what the analyser cannot know, and the same runs with the tests: `left` and `right` that do not turn in Arabic, texts, colours and addresses written into the code, `Icons.`, `DateTime.now()`, a feature that imports another one, and a question for the location outside its page. Where it is meant, say why on the line or the one above: `// check:ignore a voice runs from left to right in every language`.

It also follows every way through the source and finds what moves blindly once it has waited, for example for the server: `Navigator.of(context).pop()`, `context.go(…)`, a question or a page that opens. Meanwhile somebody may have called for help, and then it would close or cover the page of their own SOS. A sheet closes itself with `closeFbSheet(context)`, a page goes back with `fbGoBack(context)`, everything else goes through `whenInFront(context, () => …)`, which waits for its turn, or asks `context.isInFront` and gives up. What nobody has tapped on goes through `openByItself`. `showFbToast` looks by itself: above a page of an emergency only that page speaks, or whoever says `isAboutHelp`. A strip (`RunningStrip`) never lies above the running own SOS.

A redirect of a route is written with `redirectWith((read, state) => …)`. go_router asks redirects in an error zone of its own, and a provider that is read there first and fails is never heard of again.

## Parts of the app that a build can leave out

`FbBuild.health`, `sendSms`, `specialUse`, `billing` are constants, for example `--dart-define=FB_HEALTH=false`; Gradle reads the same definitions. A feature behind a switch that is off registers nothing in `lib/app/feature_modules.dart`. Whoever mentions such a feature elsewhere asks the constant first: no word about medicines without `health`, none about the subscription without `billing`.

## The licence

Everybody has seven free days and then needs a licence of their own. `licenceProvider` says what the server last said about whoever is signed in; `isClosedProvider` is true when nothing lasts any longer. Then `AppStage.closed` leaves only `/licence`, the settings with what stays, leaving a family, what is still running and everything around SOS (`gate`). A feature does nothing about it: a refusal of the server (402 `licence_required`) closes the app by itself, and a phone without internet never closes. What it costs comes from the store alone, never from us.

There are two ways to pay the same price, and the page shows only one of them. `Product.subscription` renews itself. `Product.year` is paid once, for somebody of 13 to 17 (`paysOnceProvider`), because a parent can approve that at Google and no subscription, and for a second person paid by the same Google account. Whoever pays once reads nothing about a subscription: words that differ are chosen in `licence_words.dart` and nowhere else. The server adds the year to what is left and says in `Licence.kind` which of the two runs.

When it opens again, `LicenceController.take` is the one place that sees it: it connects anew, and it has the native side fetch what it may do (`syncNow`).

`RevenueCatShop` is the only file that knows `purchases_flutter`. It needs `RC_KEY`, the public key of RevenueCat, as a `--dart-define`; without it the page says that there is no price at the moment. No key is in this repository. A key of the Test Store (`test_…`) works in debug builds only, `build.gradle.kts` refuses to build a release with it.

## Emergencies

`FbAlertPage` (red: somebody is in danger, yellow: somebody asks for you) with `FbAlertFace` and `tall` buttons, `FbPanelPage` for the same surface with something else on it, `FbShelter` for the faces around a round button, `FbHoldButton` and `FbHoldBar` for what must not happen by accident, `FbHold` for the same press in another shape. The state of a person is always an `FbPersonState`, on every face in the app. A line on the map about somebody is a `PeopleBanner`, "Ara" at the end of a row a `CallButton`, and `FbTimeState.alarm` marks the moment when somebody asked for help. Nothing red anywhere else.

## A picture and a test

```dart
void main() {
  shotGroup('mood');
  shotScreen('mood', 'week', Links.mood, prepare: teachMoods);   // six looks

  testApp('a tapped face is sent', (tester, app) async {
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    …
    expect(app.server.called('PUT $familyPath/mood'), hasLength(1));
  });
}
```

- `app.server.answer('GET $familyPath/meds', listToJson([…]))` teaches the server, `on(…)` computes an answer, `throw FakeError(409, 'conflict')` refuses, `emit('med.changed')` is a live message, `called(…)` lists what the app sent. `app.setOnline(false)` cuts the internet. `app.phone` is the native side.
- The fake server is held to the real one: `docs/api/contract.json` lists every call, live message and error, and the test fails when the app asks for something else, sends a body the server would refuse, or is taught an answer the server would never give. Correct whichever side is wrong; never the file, it is written by the server (`npm run contract`). `FakeServer(contract: false)` is only for tests of the way itself, with invented calls.
- `test/app/real_start_test.dart` starts the app as a phone does, with real files, a real database and a real server on this machine (`test/support/wire.dart`). Whatever is replaced by a stand-in everywhere else needs a test there, or one of its own.
- `test/core/channels_test.dart` compares every message to the native side with the Kotlin source, and what Kotlin reads from a notification with what the server puts in. `test/core/harness_test.dart` holds `packages/harness/mock-server.mjs`, against which the plugins are proved, to the contract as well.
- What goes wrong outside: `throw FakePage(404)` is a page that is not ours (the host while the server restarts, a hotel Wi-Fi), `throw LostAnswer()` an answer that never arrives.
- `testData('…', (time, app) { … })` tests providers without a screen, `pumpFb(tester, (context) => …)` one component. `app.l10n` has the texts.
- It is always Wednesday, 30 December 2026, 09:41. The family (Ayşe, who holds the phone, Mehmet, Zeynep, Can, Nermin, Kemal) is in `test/support/family.dart`.
- Pictures are written to `build/shots/<group>/`, all of them side by side in `_sheet.png`. Look at them; a test that passes says nothing about beauty.
- After every picture `expectTouchable` touches whatever says it can be tapped or held, in the middle and around it, and fails when the finger reaches something else. It names the element and what got the touch instead. Repair the box, there is no way to switch it off.
- `expectAnswersInSight` does the same for a panel over a map (`FbMapSheet`): it fails when a filled button of the panel is out of sight. The sheet of home opens as far as its filled buttons by itself; another one chooses its `sizes` accordingly.
- `expectWholeWords` fails when a word is broken inside or drawn smaller than its style is at the usual text size. Give the words their room (`FbBeside`, a line of their own, less beside them).
- `SHOT_LOOKS=de@2,fr@2,ar@2 flutter test …` draws all pictures in German, French and Arabic at 200 % instead of the usual looks, and checks them the same way. Do that before a page is finished and after its texts change.
- `holdDown(tester, finder, duration)` holds a button. An animation counts from the first frame after the touch, so `startGesture` and one long `pump` do not hold it at all.

## Commands

From this folder, after `source ../tool/env.sh`:

| | |
|---|---|
| `dart run tool/l10n.dart` | merge the texts, once after a checkout and after every change |
| `bash ../tool/heavy.sh flutter flutter test test/features/mood` | tests and pictures of one feature |
| `bash ../tool/check.sh app shots` | analyzer, format and all tests on GitHub, brings the pictures to `build/shots` |
| `dart format lib test tool` | |
| `dart run tool/check.dart` | the rules of the house, in two seconds |
| `bash tool/check.sh` | all of it, also with every part left out; before every commit to `main` |
| `bash ../tool/heavy.sh gradle flutter build apk --debug --dart-define-from-file=config/local.json` | |
