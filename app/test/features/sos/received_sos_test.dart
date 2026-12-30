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
    app.server.emit('sos.changed', {'id': 'sos-zeynep'});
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
    expect(find.text('Henüz ulaşmadı'), findsOneWidget);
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
    expect(find.text('Henüz ulaşmadı'), findsNothing);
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
    expect(find.text('Henüz ulaşmadı'), findsNothing);
    expect(app.read(outboxProvider).items, isEmpty);
  });

  testApp('a silent one says so too, and offers no call', (tester, app) async {
    app.knowsOf([sosJson(kind: 'silent', at: null)]);
    await app.open(tester, path: page);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Geliyorum'));
    await tester.settle();
    expect(find.text('Henüz ulaşmadı'), findsOneWidget);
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

  testApp('home shows it until it is over', (tester, app) async {
    app.knowsOf([sosJson()]);
    await app.open(tester);
    await tester.settle();
    expect(find.text('Zeynep yardım istiyor'), findsOneWidget);
    app.knowsOf([]);
    app.server.emit('sos.changed', {'id': 'sos-zeynep'});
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
