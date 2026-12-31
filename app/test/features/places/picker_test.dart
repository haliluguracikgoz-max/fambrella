import 'dart:async';

import 'package:fambrella/features/places/ui/place_mark.dart';
import 'package:fambrella/features/places/ui/size_slider.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'places.dart';

void main() {
  const post = 'POST $familyPath/places';
  const patch = 'PATCH $familyPath/places/school';
  const delete = 'DELETE $familyPath/places/school';
  const cafe = GeoPoint(41.0301, 29.0221);

  /// In the middle of the map, away from its buttons.
  const onMap = Offset(180, 250);

  GeoPoint pointIn(FakeRequest request) {
    final body = request.body! as Json;
    return GeoPoint(body.number('lat'), body.number('lng'));
  }

  LocPoint locatedAt(GeoPoint point) => LocPoint(
    at: shotTime,
    lat: point.lat,
    lng: point.lng,
    accuracy: 12,
    source: 'manual',
  );

  /// From the empty list to the map.
  Future<void> choose(WidgetTester tester, TestApp app, String kind) async {
    app.server
      ..knowsPlaces()
      ..keepsPlaces([]);
    await app.open(tester, path: '/places');
    await tester.settle();
    await tester.tap(find.text(kind));
    await tester.settle();
  }

  VoidCallback? onPressed(WidgetTester tester, String button) =>
      tester.widget<FbButton>(find.widgetWithText(FbButton, button)).onPressed;

  bool isShown(WidgetTester tester, String words) =>
      tester
          .widget<AnimatedOpacity>(
            find
                .ancestor(
                  of: find.text(words),
                  matching: find.byType(AnimatedOpacity),
                )
                .first,
          )
          .opacity ==
      1;

  Iterable<T> painters<T extends CustomPainter>(WidgetTester tester) => tester
      .widgetList<CustomPaint>(find.byType(CustomPaint))
      .map((paint) => paint.painter)
      .whereType<T>();

  group('a new place', () {
    testApp('is saved where the pin stands', (tester, app) async {
      await choose(tester, app, 'Okul');
      expect(find.text('Okul nerede?'), findsOneWidget);
      expect(find.text('150 m çevresi okul sayılır'), findsOneWidget);

      // The map begins at my own place, with a ring of 75 pixels.
      final mine = positions['ayse']!;
      await tester.dragFrom(onMap, const Offset(-120, 0));
      await tester.settle();
      await tester.tap(find.text('Burası'));
      await tester.settle();

      final request = app.server.called(post).single;
      final body = request.body! as Json;
      expect(
        {...body}..removeWhere((key, _) => const {'id', 'lng'}.contains(key)),
        {
          'name': 'Okul',
          'kind': 'school',
          'lat': closeTo(mine.lat, 1e-6),
          'radiusM': 150,
        },
      );
      expect(body['lng'], greaterThan(mine.lng));
      // 75 pixels are 150 metres, so 120 pixels are 240 metres, without the first few
      // that only tell a pull from a tap.
      expect(pointIn(request).distanceTo(mine), inInclusiveRange(180, 240.5));

      // Its page, with the grid that says what one wants to hear.
      expect(app.path, Links.place(body.str('id')));
      expect(find.text('Haber ver'), findsOneWidget);
      app.router.pop();
      await tester.settle();
      expect(app.path, '/places');
      expect(find.widgetWithText(PlaceRow, 'Okul'), findsOneWidget);
    });

    testApp('comes back to the list from its page', (tester, app) async {
      app.server
        ..knowsPlaces()
        ..keepsPlaces();
      await app.open(tester, path: '/places');
      await tester.settle();
      await tester.tap(find.byIcon(FbIcons.plus));
      await tester.settle();
      expect(app.path, '/places/new');
      await tester.tap(find.text('Başka'));
      await tester.settle();
      expect(find.text('Adı ne?'), findsOneWidget);
      await tester.enterText(find.byType(EditableText), '  Spor salonu ');
      await tester.pump();
      await tester.tap(find.text(app.l10n.coreContinue));
      await tester.settle();
      await tester.settle();
      expect(find.text('Spor salonu nerede?'), findsOneWidget);
      expect(find.text('150 m çevresi burası sayılır'), findsOneWidget);
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        app.server.called(post).single.body,
        containsPair('name', 'Spor salonu'),
      );
      app.router.pop();
      await tester.settle();
      expect(app.path, '/places');
      expect(find.widgetWithText(PlaceRow, 'Spor salonu'), findsOneWidget);
    });

    testApp('a second one of a kind needs a name', (tester, app) async {
      app.server
        ..knowsPlaces()
        ..keepsPlaces();
      await app.open(tester, path: '/places/new');
      await tester.settle();
      await tester.tap(find.text('Okul'));
      await tester.settle();
      expect(find.text('Adı ne?'), findsOneWidget);
      // Without one there is nothing to look for.
      expect(onPressed(tester, app.l10n.coreContinue), isNull);
      await tester.enterText(find.byType(EditableText), 'Kurs');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.settle();
      await tester.settle();
      expect(find.text('Kurs nerede?'), findsOneWidget);
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        app.server.called(post).single.body,
        allOf(containsPair('kind', 'school'), containsPair('name', 'Kurs')),
      );
    });

    testApp('back leads to the four kinds first', (tester, app) async {
      await choose(tester, app, 'Ev');
      expect(find.text('Ev nerede?'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.settle();
      expect(find.text('Ev nerede?'), findsNothing);
      expect(find.text(app.l10n.placesNewTitle), findsWidgets);
      expect(app.path, '/places');
      await tester.tap(find.text('İş'));
      await tester.settle();
      expect(find.text('İş yeri nerede?'), findsOneWidget);
    });

    testApp('is not made twice when the answer gets lost', (tester, app) async {
      await choose(tester, app, 'Ev');
      app.server.on(post, (_) => throw const LostAnswer());
      await tester.tap(find.text('Burası'));
      // The app may ask again by itself before it says something.
      for (var i = 0; i < 60; i++) {
        await tester.pump(const Duration(milliseconds: 500));
        if (onPressed(tester, 'Burası') != null &&
            find.byType(FbSpinner).evaluate().isEmpty) {
          break;
        }
      }
      app.server.keepsPlaces([]);
      await tester.tap(find.text('Burası'));
      await tester.settle();
      final calls = app.server.called(post);
      expect(calls.length, greaterThan(1));
      final ids = {for (final call in calls) (call.body! as Json).str('id')};
      expect(ids, hasLength(1));
      expect(app.path, Links.place(ids.single));
      await tester.pump(const Duration(seconds: 8));
    });

    testApp('says so when it could not be saved', (tester, app) async {
      await choose(tester, app, 'Ev');
      app.server.on(
        post,
        (_) => throw const FakeError(403, 'forbidden', message: 'Olmaz'),
      );
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(find.text('Olmaz'), findsOneWidget);
      expect(find.text('Ev nerede?'), findsOneWidget);
      expect(onPressed(tester, 'Burası'), isNotNull);
      await tester.pump(const Duration(seconds: 8));
    });

    testApp('its ring flies onto the map', (tester, app) async {
      app.server.keepsPlaces([]);
      await app.open(tester, path: '/places');
      await tester.settle();
      await tester.tap(find.text('Ev'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(painters<RingFlight>(tester), hasLength(1));
      await tester.settle();
      expect(find.text('Ev nerede?'), findsOneWidget);
    });

    testApp(
      'nothing flies when the phone asks for less motion',
      (tester, app) async {
        app.server.keepsPlaces([]);
        await app.open(tester, path: '/places');
        await tester.settle();
        await tester.tap(find.text('Ev'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        expect(painters<RingFlight>(tester), isEmpty);
        await tester.settle();
        expect(find.text('Ev nerede?'), findsOneWidget);
      },
      look: const Look(reduceMotion: true),
    );
  });

  group('the size', () {
    testApp('jumps from step to step', (tester, app) async {
      await choose(tester, app, 'Ev');
      final slider = tester.getRect(find.byType(SizeSlider));
      final finger = await tester.startGesture(
        slider.centerLeft + const Offset(85, 0),
      );
      await finger.moveBy(const Offset(40, 0));
      await tester.pump();
      await finger.moveBy(const Offset(60, 0));
      await tester.pump();
      expect(find.text('300 m çevresi ev sayılır'), findsOneWidget);
      await finger.moveTo(slider.centerRight);
      await finger.up();
      await tester.settle();
      expect(find.text('1 km çevresi ev sayılır'), findsOneWidget);

      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        app.server.called(post).single.body,
        containsPair('radiusM', 1000),
      );
    });

    testApp('can be changed without seeing it', (tester, app) async {
      final semantics = tester.ensureSemantics();
      await choose(tester, app, 'Ev');
      final slider = find.semantics.byLabel(app.l10n.placesSize);
      tester.semantics.increase(slider);
      await tester.settle();
      expect(find.text('200 m çevresi ev sayılır'), findsOneWidget);
      tester.semantics.decrease(slider);
      await tester.pump();
      tester.semantics.decrease(slider);
      await tester.settle();
      expect(find.text('100 m çevresi ev sayılır'), findsOneWidget);
      semantics.dispose();
    });

    testApp('grows to the left in Arabic', (tester, app) async {
      await choose(tester, app, app.l10n.corePlaceHome);
      final slider = find.byType(SizeSlider);
      final box = tester.getRect(slider);
      await tester.tapAt(box.centerLeft + const Offset(4, 0));
      await tester.settle();
      expect(tester.widget<SizeSlider>(slider).metres, 1000);
      await tester.tapAt(box.centerRight - const Offset(4, 0));
      await tester.settle();
      expect(tester.widget<SizeSlider>(slider).metres, 100);
    }, look: Look.ar);
  });

  group('"Buradayım"', () {
    testApp('brings the pin to where the phone is', (tester, app) async {
      await choose(tester, app, 'Ev');
      // The pin stands on my face, so there is nothing to bring anywhere.
      expect(isShown(tester, 'Buradayım'), isFalse);
      await tester.dragFrom(onMap, const Offset(-120, 0));
      await tester.settle();
      expect(isShown(tester, 'Buradayım'), isTrue);

      app.phone.location.position = locatedAt(cafe);
      await tester.tap(find.text('Buradayım'));
      await tester.settle();
      expect(isShown(tester, 'Buradayım'), isFalse);
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        pointIn(app.server.called(post).single).distanceTo(cafe),
        lessThan(1),
      );
    });

    testApp('explains why before Android asks', (tester, app) async {
      app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
      app.phone.location.position = locatedAt(cafe);
      await choose(tester, app, 'Ev');
      await tester.dragFrom(onMap, const Offset(-120, 0));
      await tester.settle();
      // Nobody has asked for anything so far.
      Iterable<String> questions() =>
          app.phone.core.calls.where((call) => call.startsWith('fix'));
      expect(questions(), isEmpty);
      await tester.tap(find.text('Buradayım'));
      await tester.settle();
      expect(app.path, Links.locationDisclosure);
      expect(questions(), isEmpty);

      // The position while the app is open is enough here.
      app.phone.core.refuses = {Guard.backgroundLocation};
      await tester.tap(find.text(app.l10n.coreContinue));
      await tester.settle();
      expect(questions(), ['fix location']);
      await tester.tap(find.text(app.l10n.coreNotNow));
      await tester.settle();
      expect(app.path, '/places');
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        pointIn(app.server.called(post).single).distanceTo(cafe),
        lessThan(1),
      );
    });

    testApp('says so when there is no position', (tester, app) async {
      app.phone.core.lacks([Guard.location]);
      await choose(tester, app, 'Ev');
      await tester.dragFrom(onMap, const Offset(-120, 0));
      await tester.settle();
      await tester.tap(find.text('Buradayım'));
      await tester.settle();
      await tester.tap(find.text(app.l10n.coreNotNow));
      await tester.settle();
      expect(find.text(app.l10n.placesNoPosition), findsOneWidget);
      expect(find.text('Ev nerede?'), findsOneWidget);
      await tester.pump(const Duration(seconds: 8));
    });

    testApp('works when the map cannot be loaded', (tester, app) async {
      app.replace.add(BrokenMap.instead);
      await choose(tester, app, 'Ev');
      expect(find.text(app.l10n.placesMapFailed), findsOneWidget);
      // Nobody knows where the pin would stand.
      expect(onPressed(tester, 'Burası'), isNull);
      app.phone.location.position = locatedAt(cafe);
      await tester.tap(find.text('Buradayım'));
      await tester.settle();
      expect(find.text(app.l10n.placesMapFailed), findsNothing);
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(pointIn(app.server.called(post).single), cafe);
    });

    for (final language in FbLanguage.values) {
      testApp(
        'without a map nothing covers the sentence, ${language.code}',
        (tester, app) async {
          app.replace.add(BrokenMap.instead);
          app.server.answer('GET $familyPath/places', listToJson(const []));
          await app.open(tester, path: '/places');
          await tester.settle();
          await tester.tap(find.text(app.l10n.corePlaceSchool));
          await tester.settle();
          final sentence = find.text(app.l10n.placesMapFailed);
          final button = tester.getRect(find.text(app.l10n.placesImHere));
          final shown = tester.getRect(
            find.ancestor(of: sentence, matching: find.byType(FbFadingEnd)),
          );
          expect(shown.bottom, lessThan(button.top));
          expect(shown.top, greaterThan(84), reason: 'below the arrow');
          expect(
            button.bottom,
            lessThan(tester.getRect(find.byType(FbMapPanel)).top),
          );
          // It can be read without scrolling.
          expect(tester.getSize(sentence).height, shown.height);
          expectTouchable(tester);
          expectWholeWords(tester);
        },
        look: Look(language: language, textScale: 2),
      );
    }

    testApp('the map finds the phone by itself at first', (tester, app) async {
      app.phone.location.position = locatedAt(cafe);
      await choose(tester, app, 'Ev');
      await tester.tap(find.text('Burası'));
      await tester.settle();
      expect(
        pointIn(app.server.called(post).single).distanceTo(cafe),
        lessThan(1),
      );
    });
  });

  group('changing a place', () {
    Future<void> open(WidgetTester tester, TestApp app) async {
      app.server
        ..knowsPlaces()
        ..keepsPlaces();
      await app.open(tester, path: '/places');
      await tester.settle();
      await tester.tap(find.text('Okul'));
      await tester.settle();
      await tester.tap(find.byIcon(FbIcons.pencilSimple));
      await tester.settle();
      expect(app.path, '/places/school/edit');
    }

    testApp('sends only what is new', (tester, app) async {
      await open(tester, app);
      expect(find.text('200 m çevresi okul sayılır'), findsOneWidget);
      await tester.enterText(find.byType(EditableText), 'Lise');
      await tester.pump();
      // The words follow the name.
      expect(find.text('200 m çevresi burası sayılır'), findsOneWidget);
      await tester.tap(find.text(app.l10n.coreSave));
      await tester.settle();
      expect(app.server.called(patch).single.body, {'name': 'Lise'});
      expect(app.path, Links.place('school'));
      expect(find.text('Lise'), findsWidgets);
    });

    testApp('sends nothing when nothing is new', (tester, app) async {
      await open(tester, app);
      await tester.tap(find.text(app.l10n.coreSave));
      await tester.settle();
      expect(app.server.called(patch), isEmpty);
      expect(app.path, Links.place('school'));
    });

    testApp('moves it', (tester, app) async {
      await open(tester, app);
      await tester.dragFrom(onMap, const Offset(0, -90));
      await tester.settle();
      await tester.tap(find.text(app.l10n.coreSave));
      await tester.settle();
      final request = app.server.called(patch).single;
      expect((request.body! as Json).keys.toList(), ['lat', 'lng']);
      // 75 pixels are 200 metres here.
      expect(
        pointIn(request).distanceTo(positions['zeynep']!),
        inInclusiveRange(150, 241),
      );
    });

    testApp('needs a name', (tester, app) async {
      await open(tester, app);
      await tester.enterText(find.byType(EditableText), '  ');
      await tester.pump();
      expect(onPressed(tester, app.l10n.coreSave), isNull);
    });

    testApp('reads our own words in the language of the reader', (
      tester,
      app,
    ) async {
      app.server
        ..knowsPlaces()
        ..keepsPlaces();
      await app.open(tester, path: '/places/home/edit');
      await tester.settle();
      // The family wrote "Ev".
      expect(find.text('Home'), findsOneWidget);
      await tester.tap(find.text(app.l10n.coreSave));
      await tester.settle();
      expect(app.server.called('PATCH $familyPath/places/home'), isEmpty);
    }, look: Look.en);

    testApp('deletes it only after asking', (tester, app) async {
      await open(tester, app);
      await tester.tap(find.byIcon(FbIcons.trash));
      await tester.settle();
      expect(find.text('Okul silinsin mi?'), findsOneWidget);
      await tester.tap(find.text(app.l10n.coreCancel));
      await tester.settle();
      expect(app.server.called(delete), isEmpty);

      await tester.tap(find.byIcon(FbIcons.trash));
      await tester.settle();
      await tester.tap(find.text(app.l10n.coreDelete));
      // While the two pages close, nobody reads that the place is gone.
      for (var i = 0; i < 30; i++) {
        await tester.pump(const Duration(milliseconds: 30));
        expect(find.byType(FbGone), findsNothing);
      }
      expect(app.server.called(delete), hasLength(1));
      expect(app.path, '/places');
      expect(find.text('Okul'), findsNothing);
      expect(find.text('İlkokul'), findsOneWidget);
    });

    testApp('somebody else was faster to delete it', (tester, app) async {
      await open(tester, app);
      app.server.on(delete, (_) => throw const FakeError(404, 'not_found'));
      await tester.tap(find.byIcon(FbIcons.trash));
      await tester.settle();
      await tester.tap(find.text(app.l10n.coreDelete));
      await tester.settle();
      expect(app.path, '/places');
    });
  });

  testApp('a point on the map is an answer, not a place', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    GeoPoint? answer;
    unawaited(
      app.router
          .push<GeoPoint>(Links.pointOnMap)
          .then((point) => answer = point),
    );
    await tester.settle();
    expect(find.text('Nereye?'), findsOneWidget);
    expect(find.byType(SizeSlider), findsNothing);
    await tester.tap(find.text('Burası'));
    await tester.settle();
    expect(answer!.distanceTo(positions['ayse']!), lessThan(1));
    expect(app.server.called(post), isEmpty);
  });

  testApp('the pin is up while the map moves', (tester, app) async {
    await choose(tester, app, 'Ev');
    double lift() => painters<PlaceMark>(tester).single.lift.value;
    expect(lift(), 0);
    final finger = await tester.startGesture(onMap);
    await finger.moveBy(const Offset(-40, 0));
    await tester.pump();
    await finger.moveBy(const Offset(-40, 0));
    await tester.pump();
    // An animation counts from its first frame.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(lift(), closeTo(1, 0.01));
    // A finger that rests holds it up.
    await tester.pump(const Duration(seconds: 2));
    expect(lift(), closeTo(1, 0.01));
    await finger.up();
    await tester.settle();
    await tester.settle();
    expect(lift(), closeTo(0, 0.01));
  });
}
