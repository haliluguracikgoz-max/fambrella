import 'package:fambrella/app/feature_modules.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import '../today/today_samples.dart';
import 'mood_samples.dart';

const _put = 'PUT $familyPath/mood';
const _delete = 'DELETE $familyPath/moods/2026-12-30';

void main() {
  Finder face(String name) => find.bySemanticsLabel(name);

  /// From now on the server says that the person has not agreed.
  void withoutConsent(TestApp app) => app.server.answer('GET /me', {
    'user': {...userJson(), 'consents': <String, Object?>{}},
    'memberships': [membershipJson()],
  });

  testApp('one tap on Bugün is enough', (tester, app) async {
    teachMoods(app, answered: false);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('Çok iyi'));
    await tester.settle();

    final sent = app.server.called(_put).single.body! as Json;
    expect(sent['day'], '2026-12-30');
    expect(sent['level'], 5);
    expect(sent['note'], isNull);
    expect(DateTime.parse(sent['at'] as String), isNotNull);
    // Only the answer is left.
    expect(face('Kötü'), findsNothing);
    expect(face('Çok iyi'), findsOneWidget);
    expect(find.text('Değiştir'), findsOneWidget);
  });

  testApp('without internet it counts too, and is sent later', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(face('İyi'));
    await tester.settle();
    expect(find.text('Değiştir'), findsOneWidget);
    expect(app.server.called(_put), isEmpty);

    await tester.pump(const Duration(hours: 3));
    app.setOnline(true);
    await tester.settle();
    final sent = app.server.called(_put).single.body! as Json;
    final waited = shotTime.difference(DateTime.parse(sent['at'] as String));
    expect(waited.abs(), lessThan(const Duration(minutes: 1)));
  });

  testApp('an answer ends the question of the phone, also without internet', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    await app.open(tester, path: Links.today);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(face('İyi'));
    await tester.settle();
    expect(app.phone.core.calls, contains('reminderDone mood:ayse:2026-12-30'));
  });

  testApp('the first answer ever asks whether it may be stored', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    withoutConsent(app);
    // The page belongs to another feature. Here it is two buttons.
    final page = GoRoute(
      path: Links.healthConsent,
      builder: (context, _) => Column(
        children: [
          FbButton('Evet', onPressed: () => context.pop(true)),
          FbButton('Hayır', onPressed: () => context.pop(false)),
        ],
      ),
    );
    app.replace.add(
      featureModulesProvider.overrideWithValue([
        FeatureModule(name: 'consent', routes: [page]),
        ...featureModules,
      ]),
    );
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('İyi'));
    await tester.settle();
    expect(app.server.called(_put), isEmpty);
    await tester.tap(find.text('Hayır'));
    await tester.settle();
    expect(app.server.called(_put), isEmpty);
    expect(face('Kötü'), findsOneWidget);

    await tester.tap(face('İyi'));
    await tester.settle();
    await tester.tap(find.text('Evet'));
    await tester.settle();
    expect(app.server.called(_put), hasLength(1));
    expect(face('Kötü'), findsNothing);
  });

  testApp('refused, because another phone has taken the consent back', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    await app.open(tester, path: Links.today);
    await tester.settle();
    app.server.on(
      _put,
      (_) => throw const FakeError(
        409,
        'conflict',
        details: {'consent': 'health'},
      ),
    );
    withoutConsent(app);
    await tester.tap(face('İyi'));
    await tester.settle();
    // It is not kept, and the question stands there again.
    expect(app.read(outboxProvider).items, isEmpty);
    expect(face('Kötü'), findsOneWidget);
    expect(app.read(userProvider)!.agreesTo(ConsentKind.health), isFalse);
  });

  testApp('another face, a sentence, no answer after all, and undone', (
    tester,
    app,
  ) async {
    teachMoods(app);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.text('Değiştir'));
    await tester.settle();
    await tester.tap(face('Çok iyi'));
    await tester.enterText(find.byType(TextField), '  Mandalina geldi ');
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(
      app.server.called(_put).last.body,
      allOf(containsPair('level', 5), containsPair('note', 'Mandalina geldi')),
    );
    expect(find.text('“Mandalina geldi”'), findsOneWidget);

    await tester.tap(find.text('“Mandalina geldi”'));
    await tester.settle();
    await tester.tap(find.text('Yanıtımı sil'));
    await tester.settle();
    expect(app.server.called(_delete), hasLength(1));
    // The question is back.
    expect(face('Kötü'), findsOneWidget);

    await tester.tap(find.text('Geri al'));
    await tester.settle();
    expect(app.server.called(_put), hasLength(2));
    expect(
      app.server.called(_put).last.body,
      containsPair('note', 'Mandalina geldi'),
    );
  });

  testApp('closing the sheet changes nothing', (tester, app) async {
    teachMoods(app);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.text('Değiştir'));
    await tester.settle();
    await tester.tap(face('Çok kötü'));
    await tester.settle();
    app.router.pop();
    await tester.settle();
    expect(app.server.called(_put), isEmpty);
    expect(face('İyi'), findsOneWidget);
  });

  testApp('a low answer says who hears of it, if there is somebody', (
    tester,
    app,
  ) async {
    const told = 'Böyle günlerde yakınların haber alır.';
    teachMoods(app, answered: false);
    teachToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text(told), findsNothing);
    await tester.tap(face('Kötü'));
    await tester.settle();
    expect(find.text(told), findsOneWidget);

    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': {'closeContactIds': <String>[]},
        },
      ),
    );
    app.server.emit('member.changed');
    await tester.settle();
    expect(find.text(told), findsNothing);
  });

  testApp('the week: everybody with their sentence, me last', (
    tester,
    app,
  ) async {
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    double top(Finder finder) => tester.getTopLeft(finder).dy;
    expect(
      top(find.bySemanticsLabel('Kemal')),
      lessThan(top(find.bySemanticsLabel('Ayşe (sen)'))),
    );
    expect(find.text('Yazılı bitti'), findsOneWidget);

    // A screen reader hears a week in one go, days without an answer too.
    final spoken = tester.getSemantics(find.bySemanticsLabel('Can')).value;
    expect(spoken, contains('dün: İyi'));
    expect(spoken, contains('kayıt yok'));
    expect(spoken, endsWith('bugün: Kötü'));

    // Earlier sentences are one tap away.
    teachMoods(
      app,
      week: listToJson([moodJson('can', 1, 4, note: 'Maç kazandık')]),
    );
    app.server.emit('mood.changed');
    await tester.settle();
    expect(find.text('Maç kazandık'), findsNothing);
    await tester.tap(find.bySemanticsLabel('Can'));
    await tester.settle();
    expect(find.text('Maç kazandık'), findsOneWidget);
    // I cannot change what somebody else said.
    expect(find.text('Bugünü değiştir'), findsNothing);
  });

  testApp('the question stays below the week until I answer', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    expect(find.text('Bugün nasılsın?'), findsOneWidget);
    await tester.tap(face('İdare eder'));
    await tester.settle();
    expect(find.text('Bugün nasılsın?'), findsNothing);
    expect(find.text('Bir cümle ekle'), findsOneWidget);
  });

  testApp('the daily question goes off, and back when that failed', (
    tester,
    app,
  ) async {
    const put = 'PUT $familyPath/mood-reminder';
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    await tester.ensureVisible(find.text('Her gün sor'));
    await tester.pump();
    expect(find.text('20:00'), findsOneWidget);
    await tester.tap(find.text('Her gün sor'));
    await tester.settle();
    expect(app.server.called(put).single.body, {
      'enabled': false,
      'at': '20:00',
    });
    expect(find.text('20:00'), findsNothing);

    app.server.on(put, (_) => throw const FakeError(500, 'internal'));
    await tester.tap(find.text('Her gün sor'));
    await tester.settle();
    expect(find.text('20:00'), findsNothing);
  });
}
