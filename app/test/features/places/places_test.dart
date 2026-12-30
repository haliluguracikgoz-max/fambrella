import '../../support/app.dart';
import '../../support/below_arrow.dart';
import 'places.dart';

void main() {
  const put = 'PUT $familyPath/places/school/alerts';

  /// The rows of the list from top to bottom.
  List<String> rows(WidgetTester tester) => [
    for (final row in tester.widgetList<PlaceRow>(find.byType(PlaceRow)))
      row.name,
  ];

  /// Whose faces stand in the row of a place.
  List<String> faces(WidgetTester tester, String place) => [
    for (final stack in tester.widgetList<FbAvatarStack>(
      find.descendant(
        of: find.widgetWithText(PlaceRow, place),
        matching: find.byType(FbAvatarStack),
      ),
    ))
      for (final person in stack.people) person.name,
  ];

  Finder box(String label) => find.byWidgetPredicate(
    (widget) => widget is FbCheck && plain(widget.label) == label,
  );

  bool isTicked(WidgetTester tester, String label) =>
      tester.widget<FbCheck>(box(label)).value;

  group('the list', () {
    testApp('says who is where', (tester, app) async {
      await app.open(tester, path: '/places');
      await tester.settle();
      // Home, school, work, then the others by name.
      expect(rows(tester), ['Ev', 'İlkokul', 'Okul', 'Ofis', 'Üsküdar']);
      expect(faces(tester, 'Okul'), ['Zeynep']);
      expect(faces(tester, 'İlkokul'), ['Can']);
      expect(faces(tester, 'Ofis'), ['Ayşe']);
      expect(faces(tester, 'Üsküdar'), ['Nermin']);
      expect(faces(tester, 'Ev'), isEmpty);
    });

    testApp('does not claim who is there when nobody has heard of them', (
      tester,
      app,
    ) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            // Her phone has been silent for an hour. She may be anywhere by now.
            'zeynep': {
              'presence': presenceJson(
                'ok',
                seen: const Duration(hours: 1),
                place: 'school',
              ),
            },
            'can': {
              'presence': presenceJson(
                'ok',
                seen: const Duration(minutes: 28),
                place: 'school',
              ),
            },
          },
        ),
      );
      await app.open(tester, path: '/places');
      await tester.settle();
      expect(faces(tester, 'Okul'), ['Can']);

      // The page is open for a while and nobody hears of Can either.
      await tester.pump(const Duration(minutes: 3));
      await tester.settle();
      expect(faces(tester, 'Okul'), isEmpty);
    });

    testApp('follows the server', (tester, app) async {
      await app.open(tester, path: '/places');
      await tester.settle();
      app.server
        ..keepsPlaces([
          {
            'id': 'pool',
            'name': 'Havuz',
            'kind': 'other',
            'lat': 41.0,
            'lng': 29.0,
            'radiusM': 100,
            'createdBy': 'mehmet',
          },
        ])
        ..emit('place.changed');
      await tester.settle();
      expect(rows(tester), ['Havuz']);
    });

    testApp('opens the page of a place', (tester, app) async {
      app.server.knowsPlaces();
      await app.open(tester, path: '/places');
      await tester.settle();
      await tester.tap(find.text('Okul'));
      await tester.settle();
      expect(app.path, Links.place('school'));
      expect(find.text('Zeynep burada'), findsOneWidget);
    });

    testApp('a child cannot add a place', me: 'zeynep', (tester, app) async {
      await app.open(tester, path: '/places');
      await tester.settle();
      expect(rows(tester), hasLength(5));
      expect(find.byIcon(FbIcons.plus), findsNothing);
    });

    testApp('a child without places reads who can add one', me: 'zeynep', (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath/places', listToJson(const []));
      await app.open(tester, path: '/places');
      await tester.settle();
      expect(find.text(app.l10n.placesNone), findsOneWidget);
      expect(find.text(app.l10n.placesNoneBody), findsOneWidget);
      expect(find.text(app.l10n.placesNewTitle), findsNothing);
    });
  });

  group('the page of a place', () {
    testApp('says who is there', (tester, app) async {
      Future<void> are(List<String> who) async {
        app.server
          ..answer(
            'GET $familyPath',
            familyJson(
              change: {
                for (final id in everybody)
                  id: {
                    'presence': presenceJson(
                      'ok',
                      place: who.contains(id) ? 'school' : 'home',
                    ),
                  },
              },
            ),
          )
          ..emit('member.changed');
        await tester.settle();
      }

      app.server.knowsPlaces();
      await app.open(tester, path: Links.place('school'));
      await are([]);
      expect(find.text('Şu an kimse yok'), findsOneWidget);
      await are(['can']);
      expect(find.text('Can burada'), findsOneWidget);
      await are(['can', 'zeynep']);
      expect(find.text('Zeynep ve Can burada'), findsOneWidget);
      await are(['can', 'zeynep', 'nermin']);
      expect(find.text('3 kişi burada'), findsOneWidget);
      expect(find.text(app.l10n.placesSetOff), findsOneWidget);

      // Whoever is there does not set off for it.
      await are(['ayse']);
      expect(find.text('Buradasın'), findsOneWidget);
      expect(find.text(app.l10n.placesSetOff), findsNothing);
      await are(['ayse', 'zeynep']);
      expect(find.text('Zeynep ve sen buradasınız'), findsOneWidget);
      await are(['ayse', 'zeynep', 'can']);
      expect(find.text('3 kişi burada'), findsOneWidget);
    });

    testApp(
      'pulled up it ends 8 below the arrow',
      look: Look.trHuge,
      (tester, app) async {
        app.server.knowsPlaces();
        await app.open(tester, path: Links.place('school'));
        await tester.pumpAndSettle();
        await tester.drag(find.byType(FbTitle), const Offset(0, -500));
        await tester.pumpAndSettle();
        expectBelowArrow(tester);
      },
    );

    testApp('a tick counts at once', (tester, app) async {
      app.server
        ..knowsPlaces(
          alerts: alertsJson(
            mine: {
              'school': {'zeynep': (true, true)},
              'home': {'can': (true, true)},
            },
          ),
        )
        ..answer(put, null);
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      expect(isTicked(tester, 'Zeynep gelince haber ver'), isTrue);
      expect(isTicked(tester, 'Zeynep ayrılınca haber ver'), isTrue);
      expect(isTicked(tester, 'Can gelince haber ver'), isFalse);
      // Nobody is told of their own coming and going.
      expect(box('Ayşe gelince haber ver'), findsNothing);

      await tester.tap(box('Can gelince haber ver'));
      await tester.pump();
      expect(isTicked(tester, 'Can gelince haber ver'), isTrue);
      expect(isTicked(tester, 'Can ayrılınca haber ver'), isFalse);
      await tester.settle();
      expect(wishesIn(app.server.called(put).single), {
        'zeynep': (true, true),
        'can': (true, false),
      });
    });

    testApp('says so when a tick could not be saved', (tester, app) async {
      app.server
        ..knowsPlaces()
        ..on(
          put,
          (_) => throw const FakeError(403, 'forbidden', message: 'Olmaz'),
        );
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      await tester.tap(box('Can gelince haber ver'));
      await tester.pump();
      expect(isTicked(tester, 'Can gelince haber ver'), isTrue);
      await tester.settle();
      expect(isTicked(tester, 'Can gelince haber ver'), isFalse);
      expect(find.text('Olmaz'), findsOneWidget);
      await tester.pump(const Duration(seconds: 8));
    });

    testApp('says why nothing can be heard of somebody', (tester, app) async {
      final shares = sharesJson().list('items', (share) => share);
      app.server
        ..knowsPlaces(
          alerts: alertsJson(
            mine: {
              'school': {'kemal': (true, true)},
            },
          ),
        )
        ..answer(
          'GET $familyPath/shares',
          listToJson([
            for (final share in shares)
              switch (share['memberId']) {
                'kemal' => {
                  ...share,
                  'theirs': {'mode': 'approximate'},
                },
                'nermin' => {
                  ...share,
                  'theirs': {'mode': 'off'},
                  'visible': false,
                },
                // Whoever hides from somebody does not see them either.
                'can' => {
                  ...share,
                  'mine': {'mode': 'off', 'temp': null},
                  'visible': false,
                },
                _ => share,
              },
          ]),
        );
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      expect(find.text(app.l10n.coreApproximate), findsOneWidget);
      expect(find.text(app.l10n.coreLocationHidden), findsOneWidget);
      expect(find.text(app.l10n.coreLocationHiddenByMe), findsOneWidget);
      // Only Mehmet and Zeynep are left.
      expect(find.byType(FbCheck), findsNWidgets(4));
    });

    testApp(
      'in large letters a word behind every tick, and it can be touched',
      (tester, app) async {
        app.server.knowsPlaces(
          alerts: alertsJson(
            mine: {
              'school': {'zeynep': (true, false)},
            },
          ),
        );
        await app.open(tester, path: Links.place('school'));
        await tester.settle();
        final l10n = app.l10n;
        // Two columns would have one head each.
        expect(find.byType(FbCheck), findsNothing);
        expect(find.text(l10n.placesArrives), findsNWidgets(5));
        Finder answer(String label) =>
            find.bySemanticsLabel(RegExp('.*$label.*'));

        final leaves = l10n.placesTellLeaves(name: '.*Zeynep.*');
        await tester.ensureVisible(answer(leaves));
        await tester.settle();
        expect(tester.getSize(answer(leaves)).height, FbSize.touch);
        await tester.tap(
          find.descendant(
            of: answer(leaves),
            matching: find.text(l10n.placesLeaves),
          ),
        );
        await tester.settle();
        expect(app.server.called(put).single.body, {
          'items': [
            {'memberId': 'zeynep', 'onArrive': true, 'onLeave': true},
          ],
        });
      },
      look: Look.trHuge,
    );

    testApp('says who hears of me, and where to change it', (
      tester,
      app,
    ) async {
      app.server.knowsPlaces(
        alerts: alertsJson(
          aboutMe: {
            'school': {'mehmet': (true, true), 'zeynep': (false, true)},
            'home': {'kemal': (true, true)},
          },
        ),
      );
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      final line = find.text(
        'Mehmet ve Zeynep gelişini veya ayrılışını haber alıyor',
      );
      expect(line, findsOneWidget);
      await tester.tap(line);
      await tester.settle();
      final sheet = find.byType(FbSheet);
      Finder inSheet(String words) =>
          find.descendant(of: sheet, matching: find.text(words));
      expect(inSheet(app.l10n.placesToldTitle), findsOneWidget);
      expect(inSheet(app.l10n.placesWhenYouComeAndGo), findsOneWidget);
      expect(inSheet(app.l10n.placesWhenYouGo), findsOneWidget);
      expect(inSheet('Kemal'), findsNothing);
      await tester.tap(find.text(app.l10n.placesOpenSharing));
      await tester.settle();
      expect(app.path, Links.sharing);
    });

    for (final (wishes, words) in <(Map<String, (bool, bool)>, String)>[
      (
        {'mehmet': (true, true), 'zeynep': (true, true)},
        'Mehmet ve Zeynep gelişini ve ayrılışını haber alıyor',
      ),
      ({'mehmet': (true, false)}, 'Mehmet gelişini haber alıyor'),
      ({'mehmet': (false, true)}, 'Mehmet ayrılışını haber alıyor'),
      (
        {'mehmet': (true, true), 'zeynep': (true, true), 'can': (true, true)},
        '3 kişi gelişini ve ayrılışını haber alıyor',
      ),
      (
        {'mehmet': (true, true), 'zeynep': (true, false), 'can': (true, true)},
        '3 kişi gelişini veya ayrılışını haber alıyor',
      ),
    ]) {
      testApp('says no more than is true: $words', (tester, app) async {
        app.server.knowsPlaces(alerts: alertsJson(aboutMe: {'school': wishes}));
        await app.open(tester, path: Links.place('school'));
        await tester.settle();
        expect(find.text(words), findsOneWidget);
      });
    }

    testApp(
      'somebody whose Fambrella is off hears nothing and is not heard of',
      (tester, app) async {
        app.server
          ..knowsPlaces(
            alerts: alertsJson(
              aboutMe: {
                'school': {'mehmet': (true, true), 'zeynep': (true, true)},
              },
            ),
          )
          ..answer(
            'GET $familyPath',
            familyJson(
              change: {
                'mehmet': {'presence': presenceJson('paused', off: true)},
              },
            ),
          );
        await app.open(tester, path: Links.place('school'));
        await tester.settle();
        expect(find.text(app.l10n.coreAppOff), findsOneWidget);
        expect(box('Mehmet gelince haber ver'), findsNothing);
        expect(
          find.text('Zeynep gelişini ve ayrılışını haber alıyor'),
          findsOneWidget,
        );
      },
    );

    testApp('is quiet when nobody hears of me', (tester, app) async {
      app.server.knowsPlaces();
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      expect(find.textContaining('haber alıyor'), findsNothing);
    });

    testApp(
      'a child can wish for news but not change the place',
      me: 'zeynep',
      (tester, app) async {
        app.server
          ..knowsPlaces()
          ..answer(put, null);
        await app.open(tester, path: Links.place('school'));
        await tester.settle();
        expect(find.byIcon(FbIcons.pencilSimple), findsNothing);
        await tester.tap(box('Can gelince haber ver'));
        await tester.settle();
        expect(wishesIn(app.server.called(put).single), {'can': (true, false)});
      },
    );

    testApp('says so when the place is gone', (tester, app) async {
      app.server.knowsPlaces();
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      expect(find.byType(FbGone), findsNothing);
      // Somebody else has deleted it.
      app.server
        ..keepsPlaces([])
        ..emit('place.changed');
      await tester.settle();
      expect(find.byType(FbGone), findsOneWidget);
    });

    testApp('sets off for this place', (tester, app) async {
      app.server.knowsPlaces();
      await app.open(tester, path: Links.place('school'));
      await tester.settle();
      await tester.tap(find.text(app.l10n.placesSetOff));
      await tester.settle();
      expect(app.path, '/trips/new');
      expect(app.router.state.uri.queryParameters, {'place': 'school'});
    });
  });

  testApp('home shows every place quietly and opens it', (tester, app) async {
    app.server.knowsPlaces();
    await app.open(tester);
    await tester.settle();
    final map = tester.widget<FbMap>(find.byType(FbMap).first);
    final places = map.items.whereType<MapPlace>().toList();
    expect(places.map((place) => place.id), [
      'place-home',
      'place-office',
      'place-school',
      'place-primary',
      'place-grandparents',
    ]);
    places.first.onTap!();
    await tester.settle();
    expect(app.path, Links.place('home'));
  });
}
