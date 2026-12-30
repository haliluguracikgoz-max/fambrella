# The app

Flutter 3.41.9, Android first. Read `docs/DESIGN.md` and `docs/SCREENS.md` for how it looks, `docs/api/` for what the server says. This page is about how to build a feature.

```
lib/core      machinery: ui, theme, l10n, api, outbox, live, map, native
lib/domain    what everybody shares: session, family, members, presence, shares, places
lib/modules   how a feature plugs in: FeatureModule, Links, startSos, PersonQuickActions
lib/features  one folder per feature, nobody edits another one's
lib/app       start, router, tabs, menu
test/support  the whole app with a fake server, a fake phone and a fictional family
```

A feature imports `package:fambrella/modules/modules.dart` (and Flutter), nothing else from `core`, and never another feature. **`features/mood` is the example to copy**: a read with cache, writes with and without the outbox, a page, a part of "Bugün", tests and pictures.

## A feature

1. **`<name>_module.dart`** is the only thing the app knows. It already exists and is registered. Fill in what you need: `routes`, `menu`, `today`, `personActions`, `homeBanners`, `mapLayer`, `personSettings`, `simpleTiles`, `simplePrompt`, `overlay`, `onStart`, `onSignedOut`. Paths that others open are in `Links`. An id that no longer exists shows `FbGone`, never an error.
   Order of the round buttons of a person: Nasılsın? 10, Mesaj 20, Ara 30, Yol tarifi 40, Siren 50.
2. **`data/`** holds models with `fromJson` and providers.
   - Reading: `cachedRead` (`cachedReadBy` with an id). It answers from the cache first, works offline and reloads on the live messages in `refreshOn`; `patch` applies a message without asking again.
   - Writing what must not be lost (a message, a dose, "İyiyim", a mood): `ref.read(outboxProvider).add(…)`. With `unsent:` in the read the change is on screen at once, also after a restart without internet.
   - Writing a setting: `notifier.change(next, send)`, which goes back by itself when the server refuses.
   - Today is `ref.watch(dayProvider)`, now is `clock.now()`, never `DateTime.now()`.
   - Native calls: `fbCoreProvider`, `fbAlertProvider`, `fbLocationProvider`, `fbWidgetProvider`. Wrap what may fail quietly in `quietly(…)`.
3. **`ui/`** uses `core/ui`: `FbPage`, `FbGroup` with `FbRow`, `FbTimeRow` for everything with a time, `FbData` for loading, error, offline and empty. Colours, type and distances only from `context.colors`, `context.type`, `FbSpace`. Only `start` and `end`, never `left` and `right`.
4. **Texts** go to `l10n/<name>_tr.arb` and `l10n/<name>_en.arb`, every key begins with the name of the feature. Then run `dart run tool/l10n.dart` and use `context.l10n.moodTitle`. Times, durations, distances, percentages and lists of names come from `context.format`. Never glue sentences together, never put a suffix on a name.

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
- It is always Wednesday, 30 December 2026, 09:41. The family (Ayşe, who holds the phone, Mehmet, Zeynep, Can, Nermin, Kemal) is in `test/support/family.dart`.
- Pictures are written to `build/shots/<group>/`, all of them side by side in `_sheet.png`. Look at them; a test that passes says nothing about beauty.

## Commands

From this folder, after `source ../tool/env.sh`:

| | |
|---|---|
| `dart run tool/l10n.dart` | merge the texts, once after a checkout and after every change |
| `bash ../tool/heavy.sh flutter flutter test test/features/mood` | tests and pictures of one feature |
| `bash ../tool/heavy.sh flutter flutter analyze` | must say nothing |
| `dart format lib test tool` | |
| `bash ../tool/heavy.sh gradle flutter build apk --debug --dart-define-from-file=config/local.json` | |
