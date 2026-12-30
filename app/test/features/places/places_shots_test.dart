import 'package:clock/clock.dart';

import '../../support/app.dart';
import 'places.dart';

void main() {
  const few = [Look.tr, Look.trDark, Look.trHuge];

  shotGroup('places', columns: 8);

  /// The school of the drawing: two are there, one shares only roughly, and somebody
  /// hears of me.
  void school(TestApp app) {
    final locations = locationsJson();
    app.server
      ..knowsPlaces(
        alerts: alertsJson(
          mine: {
            'school': {'zeynep': (true, true), 'can': (true, true)},
          },
          aboutMe: {
            'school': {'mehmet': (true, true)},
          },
        ),
      )
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'can': {'presence': presenceJson('ok', place: 'school')},
          },
        ),
      )
      ..answer('GET $familyPath/locations', {
        ...locations,
        'items': [
          for (final one in locations.list('items', (one) => one))
            if (one['memberId'] == 'can')
              {
                ...one,
                'point': {
                  ...one['point']! as Json,
                  'lat': 41.00285,
                  'lng': 29.0459,
                },
              }
            else
              one,
        ],
      })
      ..answer(
        'GET $familyPath/shares',
        listToJson([
          for (final share in sharesJson().list('items', (share) => share))
            if (share['memberId'] == 'kemal')
              {
                ...share,
                'theirs': {'mode': 'approximate'},
              }
            else
              share,
        ]),
      );
  }

  /// As long as names can be.
  void long(TestApp app) {
    school(app);
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'zeynep': {'displayName': 'Zeynep Nur'},
            'nermin': {'displayName': 'Büyükanne Nermin'},
            'can': {'presence': presenceJson('ok', place: 'school')},
          },
        ),
      )
      ..answer(
        'GET $familyPath/places',
        listToJson([
          for (final place in placesJson().list('items', (one) => one))
            if (place['id'] == 'school')
              {...place, 'name': 'Kadıköy Anadolu Lisesi'}
            else
              place,
        ]),
      );
  }

  void none(TestApp app) => app.server
    ..knowsPlaces()
    ..answer('GET $familyPath/places', listToJson(const []));

  Future<void> Function(WidgetTester, TestApp) choose(
    String Function(L10n l10n) kind,
  ) => (tester, app) async {
    await tester.tap(find.text(kind(app.l10n)));
    await tester.settle();
  };
  final toSchool = choose((l) => l.corePlaceSchool);

  shotScreen('places', 'list', '/places');
  shotScreen('places', 'list-empty', '/places', prepare: none);
  shotScreen(
    'places',
    'list-none',
    '/places',
    looks: few,
    me: 'zeynep',
    prepare: none,
  );

  shotScreen('places', 'pick', '/places', prepare: none, act: toSchool);
  shotScreen(
    'places',
    'pick-moving',
    '/places',
    looks: const [Look.tr, Look.trDark],
    prepare: none,
    act: (tester, app) async {
      await toSchool(tester, app);
      final finger = await tester.startGesture(const Offset(180, 200));
      await finger.moveBy(const Offset(-40, 60));
      await tester.pump();
      await finger.moveBy(const Offset(-60, 80));
      await tester.pump();
    },
  );
  shotScreen(
    'places',
    'pick-failed',
    '/places',
    looks: few,
    prepare: (app) {
      none(app);
      app.replace.add(BrokenMap.instead);
    },
    act: toSchool,
  );
  shotScreen(
    'places',
    'name',
    '/places',
    looks: few,
    prepare: none,
    act: choose((l) => l.placesOther),
  );

  shotScreen('places', 'place', Links.place('school'), prepare: school);
  shotScreen(
    'places',
    'place-pulled',
    Links.place('school'),
    looks: const [Look.trLarge, Look.trHuge],
    prepare: school,
    act: (tester, app) =>
        tester.drag(find.byType(FbHandle), const Offset(0, -500)),
  );
  shotScreen(
    'places',
    'place-nobody',
    Links.place('home'),
    looks: const [Look.tr],
    prepare: (app) => app.server.knowsPlaces(),
  );
  shotScreen(
    'places',
    'place-many',
    Links.place('home'),
    looks: few,
    prepare: (app) => app.server
      ..knowsPlaces(
        alerts: alertsJson(
          aboutMe: {
            'home': {
              'mehmet': (true, true),
              'zeynep': (true, false),
              'nermin': (true, true),
            },
          },
        ),
      )
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            for (final id in ['ayse', 'mehmet', 'zeynep', 'can'])
              id: {'presence': presenceJson('ok', place: 'home')},
          },
        ),
      )
      ..answer('GET $familyPath/locations', _atHome()),
  );
  shotScreen(
    'places',
    'place-long',
    Links.place('school'),
    looks: const [Look.tr, Look.deLarge, Look.trHuge],
    prepare: long,
  );
  shotScreen(
    'places',
    'place-told',
    Links.place('school'),
    looks: few,
    prepare: school,
    act: (tester, app) async {
      // In large letters it stands further down.
      final line = find.textContaining('haber alıyor');
      await tester.dragUntilVisible(
        line,
        find.byType(FbMapSheet),
        const Offset(0, -120),
      );
      await tester.settle();
      await tester.tap(line);
    },
  );

  shotScreen(
    'places',
    'edit',
    '/places/school/edit',
    looks: const [Look.tr, Look.trDark, Look.en, Look.trHuge],
    prepare: long,
  );
  shotScreen(
    'places',
    'delete',
    '/places/school/edit',
    looks: const [Look.tr],
    act: (tester, app) => tester.tap(find.byIcon(FbIcons.trash)),
  );
  shotScreen(
    'places',
    'point',
    Links.pointOnMap,
    looks: const [Look.tr, Look.trDark],
  );

  // The way of the ring from the page before onto the map, frame by frame.
  for (final time in [0, 70, 140, 210, 280, 350]) {
    testWidgets('shot places/flight-$time', (tester) async {
      await withClock(Clock.fixed(shotTime), () async {
        final view = ShotView.prepare(tester, Look.tr, statusBar: true);
        final app = TestApp();
        none(app);
        await app.open(tester, path: '/places', wrap: view.wrap);
        await view.settle();
        await tester.tap(find.text('Okul'));
        await tester.pump();
        // The map needs its first frame to know where it looks.
        await tester.pump();
        await tester.pump(Duration(milliseconds: time));
        await view.capture('places', 'flight-$time');
        await app.close(tester);
      });
    });
  }
}

/// Four people in different rooms of the same house.
Json _atHome() {
  final all = locationsJson();
  final rooms = {
    'ayse': const GeoPoint(40.98372, 29.02668),
    'mehmet': const GeoPoint(40.98348, 29.02692),
    'zeynep': const GeoPoint(40.98364, 29.02704),
    'can': const GeoPoint(40.98355, 29.02665),
  };
  return {
    ...all,
    'items': [
      for (final item in all.list('items', (item) => item))
        if (rooms[item.str('memberId')] case final at?)
          {
            ...item,
            'point': {
              ...item.object('point', (point) => point),
              'lat': at.lat,
              'lng': at.lng,
              'motion': 'still',
              'source': 'still',
            },
          },
    ],
  };
}
