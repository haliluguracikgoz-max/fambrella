import 'package:clock/clock.dart';

import '../../support/app.dart';
import 'sos_samples.dart';

/// Somebody else's emergency, on the real pages.
void main() {
  const respond = 'POST $familyPath/sos/sos-zeynep/respond';
  final page = Links.sos('sos-zeynep');

  List<Object?> said(TestApp app) => [
    for (final call in app.server.called(respond))
      (call.body! as Json)['state'],
  ];

  testApp('says who, where and since when, and tells that it was seen', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson()]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
    expect(find.textContaining('Evden '), findsOneWidget);
    expect(find.text('Konum: 40.97890, 29.03500'), findsOneWidget);
    expect(find.text('112'), findsOneWidget);
    expect(said(app), ['seen']);
  });

  testApp('“Geliyorum” is told, and then the button shows the way', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson()]);
    await app.open(tester, path: page);
    await tester.settle();
    await tester.tap(find.text('Geliyorum'));
    app.knowsOf([
      sosJson(knows: {'ayse': 'coming', 'mehmet': 'reached'}),
    ]);
    app.server.emit('sos.changed', {'id': 'sos-zeynep', 'memberId': 'zeynep'});
    await tester.settle();
    expect(said(app), ['seen', 'coming']);
    expect(find.text('Yol tarifi'), findsOneWidget);
    expect(find.text('Geliyorum'), findsNothing);
  });

  testApp('“Geliyorum” without internet is kept, and the page says so', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson()]);
    await app.open(tester, path: page);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    // Zeynep does not know, so nothing may look as if she did. A call may get through.
    expect(find.text('Zeynep henüz haber almadı'), findsOneWidget);
    expect(find.text('İnternet gelince haber verilecek'), findsOneWidget);
    expect(
      tester.getTopLeft(find.text('Ara')).dx,
      lessThan(tester.getTopLeft(find.text('Yol tarifi')).dx),
    );
    final pressed = clock.now();
    await tester.pump(const Duration(minutes: 12));
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 10));
    await tester.settle();
    expect(said(app).last, 'coming');
    final body =
        app.server.requests
                .lastWhere((request) => request.path.endsWith('/respond'))
                .body!
            as Json;
    expect(
      pressed.difference(body.time('at')),
      lessThan(const Duration(seconds: 5)),
    );
    expect(find.text('Zeynep henüz haber almadı'), findsNothing);
    expect(find.text('Geliyorum'), findsNothing);
    expect(find.text('Yol tarifi'), findsOneWidget);
  });

  testApp('one that comes too late for the server is dropped quietly', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson()]);
    await app.open(tester, path: page);
    await tester.settle();
    app.server.on(
      'POST $familyPath/sos/sos-zeynep/respond',
      (_) => throw const FakeError(410, 'gone'),
    );
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    // Whoever still wants to come presses it once more.
    expect(find.text('Geliyorum'), findsOneWidget);
    expect(find.text('Zeynep henüz haber almadı'), findsNothing);
    expect(app.read(outboxProvider).items, isEmpty);
  });

  for (final by in const [Duration(hours: -2), Duration(hours: 2)]) {
    testApp('a clock that is off by ${by.inHours} h changes no answer', (
      tester,
      app,
    ) async {
      app
        ..phoneIsOffBy = by
        ..phone.core.setClockAhead(-by);
      app.knowsOf([sosJson(since: const Duration(hours: 3))]);
      await app.open(tester, path: page);
      await tester.settle();
      await tester.tap(find.text('Geliyorum'));
      await tester.settle();
      // With the time of the phone the server would refuse it as two hours old, and the
      // button would come back without a word.
      final body = app.server.called(respond).last.body! as Json;
      expect(body['state'], 'coming');
      expect(
        body.time('at').difference(shotTime).abs(),
        lessThan(const Duration(minutes: 1)),
      );
    });
  }

  testApp('a silent one says so too, and offers no call', (tester, app) async {
    app.knowsOf([sosJson(kind: 'silent', at: null)]);
    await app.open(tester, path: page);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    expect(find.text('Zeynep henüz haber almadı'), findsOneWidget);
    expect(find.text('Ara'), findsNothing);
  });

  testApp('“Geliyorum” is not told any more after an hour, but said anew', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson()]);
    await app.open(tester, path: page);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    expect(find.text('Geliyorum'), findsNothing);
    await tester.pump(const Duration(minutes: 63));
    await tester.settle();
    expect(find.text('Geliyorum'), findsOneWidget);

    app.setOnline(true);
    await tester.pump(const Duration(seconds: 10));
    await tester.settle();
    expect(said(app), isNot(contains('coming')));
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    expect(said(app).last, 'coming');
  });

  testApp('during a silent one nobody can call or end it from here', (
    tester,
    app,
  ) async {
    app.knowsOf([
      sosJson(kind: 'silent', knows: {'ayse': 'seen', 'nermin': 'coming'}),
    ]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.text('Arama, mesaj atma'), findsOneWidget);
    expect(find.text('Ara'), findsNothing);
    expect(find.text('SOS’u bitir'), findsNothing);
    expect(
      find.textContaining('Acil yardım ekipleri dışında kimseye söyleme'),
      findsOneWidget,
    );
    // The faces show only those who may know of it.
    expect(find.text('Mehmet'), findsNothing);
  });

  testApp('without a position it says so and still offers everything', (
    tester,
    app,
  ) async {
    app.knowsOf([sosJson(at: null)]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.textContaining('Konumu henüz bilinmiyor'), findsOneWidget);
    expect(find.text('Geliyorum'), findsOneWidget);
    expect(find.text('Ara'), findsOneWidget);
  });

  testApp('an old position is named with its age', (tester, app) async {
    app.knowsOf([
      sosJson(
        since: const Duration(minutes: 30),
        seenAt: const Duration(minutes: 12),
      ),
    ]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.text('Konum, 12 dk önce: 40.97890, 29.03500'), findsOneWidget);
  });

  testApp('two at once: each leads to the other', (tester, app) async {
    app.knowsOf([
      sosJson(),
      sosJson(id: 'sos-kemal', who: 'kemal', kind: 'crash'),
    ]);
    await app.open(tester, path: page);
    await tester.settle();
    await tester.tap(find.text('Kemal kaza geçirmiş olabilir'));
    await tester.settle();
    expect(app.path, Links.sos('sos-kemal'));
    expect(find.text('Kemal kaza geçirmiş olabilir'), findsOneWidget);
    expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
  });

  group('whoever reads it may need help too', () {
    final row = find.text('Bana da yardım lazım');

    testApp('one row leads to the button, which still has to be held', (
      tester,
      app,
    ) async {
      app.knowsOf([sosJson()]);
      await app.open(tester, path: page);
      await tester.settle();
      expect(
        tester.getTopLeft(row).dy,
        greaterThan(tester.getTopLeft(find.text('Acil çağrı')).dy),
      );
      await tester.tap(row);
      await tester.settle();
      expect(app.path, Links.emergency);
      expect(find.byType(FbHoldButton), findsOneWidget);
      expect(app.phone.alert.calls, isEmpty);
    });

    testApp('also while the page still loads or does not get through', (
      tester,
      app,
    ) async {
      app.setOnline(false);
      await app.open(tester, path: page);
      await tester.settle();
      expect(row, findsOneWidget);
    });

    testApp('an own silent SOS takes nothing away: it would show', (
      tester,
      app,
    ) async {
      app
        ..knowsOf([sosJson()])
        ..runsSos(kind: SosKind.silent);
      await app.open(tester, path: page);
      await tester.settle();
      expect(row, findsOneWidget);
      expect(find.textContaining('SOS açık'), findsNothing);
    });

    testApp('two in danger at once: each SOS goes on without the other', (
      tester,
      app,
    ) async {
      app
        ..knowsOf([sosJson()])
        ..runsSos(knows: {'zeynep': 'reached', 'mehmet': 'coming'});
      await app.open(tester, path: page);
      await tester.settle();
      // Hers fills the page. The strip leads to the own one, so the row is not needed.
      expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
      expect(row, findsNothing);
      await tester.tap(find.textContaining('SOS açık'));
      await tester.settle();
      expect(find.text('Mehmet geliyor'), findsOneWidget);
      expect(find.byType(FbHoldBar), findsOneWidget);

      // Hers is over: the own one goes on.
      app.knowsOf([]);
      app.server.emit('sos.changed', {
        'id': 'sos-zeynep',
        'memberId': 'zeynep',
      });
      await tester.settle();
      expect(find.text('Mehmet geliyor'), findsOneWidget);
      expect(app.phone.alert.calls, isEmpty);

      // And the other way round: she needs help again, and the own one is over.
      app.knowsOf([sosJson()]);
      app.server.emit('sos.changed', {
        'id': 'sos-zeynep',
        'memberId': 'zeynep',
      });
      await tester.settle();
      app.phone.alert.setSos(null);
      await tester.settle();
      app.router.go(Links.home);
      await tester.settle();
      expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
      expect(find.textContaining('SOS açık'), findsNothing);
      expect(said(app), everyElement('seen'));
    });
  });

  testApp('home shows it until it is over', (tester, app) async {
    app.knowsOf([sosJson()]);
    await app.open(tester);
    await tester.settle();
    expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
    app.knowsOf([]);
    app.server.emit('sos.changed', {'id': 'sos-zeynep', 'memberId': 'zeynep'});
    await tester.settle();
    expect(find.text('Zeynep yardım istiyor'), findsNothing);
  });

  testApp('one that this person may not know of gives nothing away', (
    tester,
    app,
  ) async {
    app.knowsOf([]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.textContaining('yardım istiyor'), findsNothing);
    expect(said(app), isEmpty);
  });
}
