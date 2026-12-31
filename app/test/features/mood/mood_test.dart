import 'package:fambrella/app/feature_modules.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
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

  /// The page belongs to another feature. Here it is two buttons.
  void teachConsentPage(TestApp app) {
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
  }

  testApp('one tap on Bugün is enough', (tester, app) async {
    teachMoods(app, answered: false);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('Çok iyi'));
    await tester.settle();

    final sent = app.server.called(_put).single.body! as Json;
    expect(sent['day'], '2026-12-30');
    expect(sent['level'], 5);
    expect(sent['note'], isNull);
    expect(DateTime.parse(sent['at'] as String), isNotNull);
    // Only the answer is left, and once the offer to say more.
    expect(face('Kötü'), findsNothing);
    expect(find.bySemanticsLabel(RegExp('Çok iyi')), findsOneWidget);
    expect(find.text('Değiştir'), findsOneWidget);
    expect(find.text('Ailen görecek'), findsOneWidget);
    await tester.tap(find.text('Bir cümle ekle'));
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Karne günü');
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(
      app.server.called(_put).last.body,
      allOf(containsPair('level', 5), containsPair('note', 'Karne günü')),
    );
    expect(find.text('“Karne günü”'), findsOneWidget);
    expect(find.text('Bir cümle ekle'), findsNothing);
  });

  testApp('the week is one tap away, answered or not', (tester, app) async {
    teachMoods(app, answered: false);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.text('Bu hafta nasıldık?'));
    await tester.settle();
    expect(app.path, Links.mood);
    app.router.pop();
    await tester.settle();

    await tester.tap(face('İyi'));
    await tester.settle();
    await tester.tap(find.text('Bu hafta nasıldık?'));
    await tester.settle();
    expect(app.path, Links.mood);
  });

  testApp('a week in which nobody said anything is not offered', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    app.server.answer('GET $familyPath/moods', listToJson(const []));
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text('Keyfin nasıl?'), findsOneWidget);
    expect(find.text('Bu hafta nasıldık?'), findsNothing);
  });

  testApp('without internet it counts too, and is sent later', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    onlyMoodToday(app);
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
    onlyMoodToday(app);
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
    teachConsentPage(app);
    onlyMoodToday(app);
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
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    app.server.on(
      _put,
      (_) => throw const FakeError(
        409,
        'conflict',
        message: 'Önce onay vermen gerekiyor.',
        details: {'consent': 'health'},
      ),
    );
    withoutConsent(app);
    await tester.tap(face('İyi'));
    await tester.settle();
    // It is not kept, and the question stands there again.
    expect(app.read(outboxProvider).items, isEmpty);
    expect(find.text('Önce onay vermen gerekiyor.'), findsOneWidget);
    expect(face('Kötü'), findsOneWidget);
    expect(app.read(userProvider)!.agreesTo(ConsentKind.health), isFalse);
  });

  testApp('a refused sentence is told, and the face stays', (
    tester,
    app,
  ) async {
    teachMoods(app);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    app.server.on(
      _put,
      (_) =>
          throw const FakeError(403, 'forbidden', message: 'Hesabın kısıtlı.'),
    );
    await tester.tap(find.text('Değiştir'));
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Yeni bir cümle');
    await tester.pump();
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(find.text('Hesabın kısıtlı.'), findsOneWidget);
    expect(find.text('“Yeni bir cümle”'), findsNothing);
    expect(find.text('Değiştir'), findsOneWidget);
  });

  testApp('another face, a sentence, no answer after all, and undone', (
    tester,
    app,
  ) async {
    teachMoods(app);
    onlyMoodToday(app);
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
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(find.text('Değiştir'));
    await tester.settle();
    await tester.tap(face('Çok kötü'));
    await tester.settle();
    app.router.pop();
    await tester.settle();
    expect(app.server.called(_put), isEmpty);
    expect(find.bySemanticsLabel(RegExp('İyi')), findsOneWidget);
  });

  testApp('a low answer says who hears of it, if there is somebody', (
    tester,
    app,
  ) async {
    const told = 'Yakınların haber alacak';
    teachMoods(app, answered: false);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('Kötü'));
    await tester.settle();
    expect(find.text(told), findsOneWidget);
    expect(find.text('Bir cümle ekle'), findsOneWidget);
  });

  testApp('without close contacts a low answer is like any other', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': {'closeContactIds': <String>[]},
        },
      ),
    );
    teachMoods(app, answered: false);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('Kötü'));
    await tester.settle();
    expect(find.text('Ailen görecek'), findsOneWidget);
  });

  testApp('nor does it say that they are told when their app is off', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': {
            'closeContactIds': ['mehmet'],
            'alarmContactIds': ['kemal'],
          },
          'mehmet': {'presence': presenceJson('paused', off: true)},
        },
      ),
    );
    teachMoods(app, answered: false);
    onlyMoodToday(app);
    await app.open(tester, path: Links.today);
    await tester.settle();
    await tester.tap(face('Kötü'));
    await tester.settle();
    expect(find.text('Ailen görecek'), findsOneWidget);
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
  });

  testApp('another day: its name, its column, or a gliding finger', (
    tester,
    app,
  ) async {
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    expect(find.text('Bugün'), findsOneWidget);
    expect(find.text('Dolgu yapıldı'), findsOneWidget);

    await tester.tap(find.text('Sal'));
    await tester.settle();
    expect(find.text('Salı'), findsOneWidget);
    expect(find.text('Maç kazandık'), findsOneWidget);
    expect(find.text('Dolgu yapıldı'), findsNothing);

    // Beside the face of whoever it is, as far down as the week goes.
    final monday = tester.getCenter(find.text('Pzt')).dx;
    final kemal = tester.getCenter(find.bySemanticsLabel('Kemal')).dy;
    await tester.tapAt(Offset(monday, kemal));
    await tester.settle();
    expect(find.text('Pazartesi'), findsOneWidget);
    expect(find.text('Börek yaptım'), findsOneWidget);

    // Nobody has said anything on Thursday, so there is nothing to say about it.
    final thursday = tester.getCenter(find.text('Per')).dx;
    final finger = await tester.startGesture(Offset(monday, kemal));
    await finger.moveTo(Offset((monday + thursday) / 2, kemal));
    await finger.moveTo(Offset(thursday, kemal));
    await finger.up();
    await tester.settle();
    expect(find.text('Börek yaptım'), findsNothing);
    expect(find.text('Perşembe'), findsNothing);
  });

  testApp('a face opens the week of this person, also for a screen reader', (
    tester,
    app,
  ) async {
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    final kemal = tester.getRect(find.bySemanticsLabel('Kemal'));
    await tester.tapAt(Offset(42, kemal.center.dy));
    await tester.settle();
    expect(find.text('Kemal'), findsOneWidget);
    expect(find.text('Börek yaptım'), findsNothing);
    expect(find.text('Dün'), findsOneWidget);
    app.router.pop();
    await tester.settle();

    tester.semantics.tap(find.semantics.byLabel('Nermin'));
    await tester.settle();
    // Newest first, with the word where there is no sentence.
    expect(
      tester.getTopLeft(find.text('Hepiniz buradaydınız').last).dy,
      lessThan(tester.getTopLeft(find.text('Börek yaptım').last).dy),
    );
    expect(find.text('İdare eder'), findsWidgets);
  });

  testApp('only my face of today can still change', (tester, app) async {
    teachMoods(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    // What others have said leads nowhere.
    await tester.tap(find.text('Dolgu yapıldı'));
    await tester.settle();
    expect(find.text('Kaydet'), findsNothing);

    await tester.tap(find.bySemanticsLabel('Bugünü değiştir'));
    await tester.settle();
    await tester.tap(face('Çok iyi').last);
    await tester.enterText(find.byType(TextField), 'Erken çıktım');
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(app.server.called(_put).single.body, containsPair('level', 5));

    // My own sentence stands with the others and can change as well.
    await tester.tap(find.text('Erken çıktım'));
    await tester.settle();
    expect(find.text('Kaydet'), findsOneWidget);
  });

  testApp('the question stays below the week until I answer', (
    tester,
    app,
  ) async {
    teachMoods(app, answered: false);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    expect(find.text('Keyfin nasıl?'), findsOneWidget);
    await tester.tap(face('İdare eder'));
    await tester.settle();
    expect(find.text('Keyfin nasıl?'), findsNothing);
    expect(face('Bugünü değiştir'), findsOneWidget);
    // The place for a sentence is above, so the message does not offer it.
    expect(find.text('Ailen görecek'), findsOneWidget);
    await tester.pump(const Duration(seconds: 4));
    await tester.settle();
    await tester.tap(find.text('Bir cümle ekle'));
    await tester.settle();
    expect(find.text('Kaydet'), findsOneWidget);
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

  testApp('nobody is asked every day before moods may be stored', (
    tester,
    app,
  ) async {
    const put = 'PUT $familyPath/mood-reminder';
    teachMoods(app);
    app.server.answer('GET $familyPath/mood-reminder', {
      'enabled': false,
      'at': '20:00',
    });
    withoutConsent(app);
    teachConsentPage(app);
    await app.open(tester, path: Links.mood);
    await tester.settle();
    await tester.ensureVisible(find.text('Her gün sor'));
    await tester.pump();
    await tester.tap(find.text('Her gün sor'));
    await tester.settle();
    await tester.tap(find.text('Hayır'));
    await tester.settle();
    expect(app.server.called(put), isEmpty);
    expect(find.text('20:00'), findsNothing);

    await tester.tap(find.text('Her gün sor'));
    await tester.settle();
    await tester.tap(find.text('Evet'));
    await tester.settle();
    expect(app.server.called(put).single.body, {
      'enabled': true,
      'at': '20:00',
    });
    expect(find.text('20:00'), findsOneWidget);
  });
}
