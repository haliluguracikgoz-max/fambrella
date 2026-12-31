import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import '../meds/meds_samples.dart';
import 'simple_samples.dart';

/// Taken at 09:30, so it is due at 09:41.
Json _dueNow({String id = 'drops', String name = 'Göz damlası'}) =>
    medJson(id, of: 'nermin', name: name, dose: '2 damla', times: ['09:30']);

void main() {
  const page = '/simple/meds';

  Future<BigPhone> open(
    WidgetTester tester,
    TestApp app,
    List<Json> meds, {
    Map<String, Map<String, String>> went = const {},
    String path = Links.simple,
  }) async {
    final phone = bigButtons(app);
    MedsServer(app, meds, went: went);
    await app.open(tester, path: path);
    await tester.settle();
    return phone;
  }

  List<(String, String)> answers(TestApp app) => [
    for (final item in app.server.requests)
      if (item.method == 'POST' && item.path.contains('/doses/'))
        (item.path.split('/').last, (item.body! as Json).str('state')),
  ];

  testApp('the tile is only there for whoever takes something', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [antibiotic()]);
    expect(find.text('İlaçlarım'), findsNothing, reason: 'It is for Ayşe');
    expect(find.text('İyiyim'), findsOneWidget);
  });

  testApp('a dose that is due is one question', me: 'nermin', (
    tester,
    app,
  ) async {
    final phone = await open(tester, app, [_dueNow(), bloodPressure()]);
    expect(find.text('09:30'), findsOneWidget);
    await tester.tap(find.text('İlaçlarım'));
    await tester.settle();
    expect(app.path, page);
    expect(find.text('İlacını aldın mı?'), findsOneWidget);
    expect(find.text('Göz damlası'), findsOneWidget);
    expect(find.text('2 damla'), findsOneWidget);
    expect(find.text('Tansiyon ilacı'), findsNothing);

    await tester.tap(find.text('Aldım'));
    await tester.settle();
    expect(answers(app), [('drops-0-0930', 'taken')]);
    expect(find.text('Aldığını kaydettik'), findsOneWidget);
    expect(phone.sounds, [BigSound.done]);
    await tester.tap(find.text('Tamam'));
    await tester.settle();
    // Nothing else waits. The tile tells the next one.
    expect(app.path, Links.simple);
    expect(find.text('09:30'), findsNothing);
    expect(find.text('21:00'), findsOneWidget);
  });

  testApp('it says when nobody hears of a missed dose any more', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app, change: allOff);
    MedsServer(app, [bloodPressure()]);
    await app.open(tester, path: page);
    await tester.settle();
    expect(
      find.text(app.l10n.medsHearers(who: 'nobody', names: '')),
      findsOneWidget,
    );
    expect(
      find.text(app.l10n.safetyAllOff(n: 1, names: 'Ayşe')),
      findsOneWidget,
    );
  });

  testApp('nothing about it as long as somebody does', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [bloodPressure()], path: page);
    expect(find.byIcon(FbIcons.warningCircle), findsNothing);
  });

  testApp('several at one time are one question', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [
      _dueNow(),
      _dueNow(id: 'heart', name: 'Kalp ilacı'),
    ], path: page);
    expect(find.text('İlaçlarını aldın mı?'), findsOneWidget);
    expect(find.text('Göz damlası'), findsOneWidget);
    expect(find.text('Kalp ilacı'), findsOneWidget);
    await tester.tap(find.text('Aldım'));
    await tester.settle();
    expect(answers(app), [
      ('drops-0-0930', 'taken'),
      ('heart-0-0930', 'taken'),
    ]);
  });

  testApp('a wrong tap is taken back, and the question stands there again', (
    tester,
    app,
  ) async {
    await open(tester, app, [_dueNow()], path: page);
    await tester.tap(find.text('Aldım'));
    await tester.settle();
    await tester.tap(find.text('Yanlış bastım'));
    await tester.settle();
    expect(answers(app).last, ('drops-0-0930', 'due'));
    expect(find.text('İlacını aldın mı?'), findsOneWidget);
  }, me: 'nermin');

  testApp('a trembling second tap answers nothing', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(
      tester,
      app,
      [_dueNow(), bloodPressure()],
      went: {
        'pressure': {'0 09:00': 'missed'},
      },
      path: page,
    );
    final took = tester.getCenter(find.text('Aldım'));
    await tester.tapAt(took);
    await tester.pump(const Duration(milliseconds: 150));
    await tester.tapAt(took);
    await tester.settle();
    expect(find.text('Aldığını kaydettik'), findsOneWidget);
    expect(answers(app), hasLength(1));

    // What was missed comes next, and only then.
    await tester.tap(find.text('Tamam'));
    await tester.pump(const Duration(milliseconds: 150));
    await tester.tapAt(took);
    await tester.settle();
    expect(find.text('Tansiyon ilacı'), findsOneWidget);
    expect(answers(app), hasLength(1));
  });

  testApp('later: the phone asks again, and the tile stays lit', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [_dueNow()]);
    await tester.tap(find.text('İlaçlarım'));
    await tester.settle();
    await tester.tap(find.text('10 dakika sonra sor'));
    await tester.settle();
    expect(find.text('10 dakika sonra yine soracağız'), findsOneWidget);
    expect(
      app.phone.core.calls.where((call) => call.startsWith('snoozeReminder')),
      hasLength(1),
    );
    await tester.tap(find.text('Tamam'));
    await tester.settle();
    expect(app.path, Links.simple);
    expect(find.text('09:30'), findsOneWidget);
    expect(answers(app), isEmpty);
  });

  testApp('a missed one can still be taken, or not', me: 'nermin', (
    tester,
    app,
  ) async {
    final phone = await open(
      tester,
      app,
      [bloodPressure()],
      went: {
        'pressure': {'0 09:00': 'missed'},
      },
      path: page,
    );
    expect(find.text('10 dakika sonra sor'), findsNothing);
    await tester.tap(find.text('Almadım'));
    await tester.settle();
    expect(answers(app), [('pressure-0-0900', 'skipped')]);
    expect(find.text('Almadığını kaydettik'), findsOneWidget);
    expect(phone.sounds, [BigSound.noted]);
  });

  testApp('nothing waits: the day, and one that is taken a little early', (
    tester,
    app,
  ) async {
    await open(tester, app, [
      medJson(
        'noon',
        of: 'nermin',
        name: 'Demir hapı',
        times: ['12:00', '20:00'],
      ),
      bloodPressure(),
    ], path: page);
    expect(find.text('Sıradaki 12:00'), findsOneWidget);
    expect(find.text('Alındı'), findsOneWidget, reason: '09:00');
    expect(find.text('Şimdi aldım'), findsOneWidget, reason: 'only at 12:00');
    await tester.ensureVisible(find.text('Şimdi aldım'));
    await tester.pump();
    await tester.tap(find.text('Şimdi aldım'));
    await tester.settle();
    expect(answers(app), [('noon-0-1200', 'taken')]);
    expect(find.text('Aldığını kaydettik'), findsOneWidget);
  }, me: 'nermin');

  testApp('without internet it counts at once', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [_dueNow()], path: page);
    app.setOnline(false);
    await tester.tap(find.text('Aldım'));
    await tester.settle();
    expect(find.text('Aldığını kaydettik'), findsOneWidget);
    await tester.tap(find.text('Tamam'));
    await tester.settle();
    expect(app.path, Links.simple);
    expect(find.text('09:30'), findsNothing);
    expect(app.read(outboxProvider).items, hasLength(1));
  });

  testApp('refused, it says why and asks again', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [_dueNow()], path: page);
    app.server.on(
      'POST $familyPath/doses/drops-0-0930',
      (_) => throw const FakeError(409, 'conflict', message: 'Henüz çok erken'),
    );
    await tester.tap(find.text('Aldım'));
    await tester.settle();
    expect(find.text('Kaydedilemedi'), findsOneWidget);
    expect(find.text('Henüz çok erken'), findsOneWidget);
    await tester.tap(find.text('Tamam'));
    await tester.settle();
    expect(find.text('İlacını aldın mı?'), findsOneWidget);
  });

  testApp(
    'somebody was quicker: it says who, and does not ask again',
    me: 'nermin',
    (tester, app) async {
      await open(tester, app, [_dueNow()], path: page);
      const quicker = 'Göz damlası: Ayşe bu dozu zaten işaretledi, saat 09:31.';
      app.server.on(
        'POST $familyPath/doses/drops-0-0930',
        (_) => {
          'id': 'drops-0-0930',
          'counted': false,
          'reason': 'alreadyTaken',
          'message': quicker,
        },
      );
      await tester.tap(find.text('Aldım'));
      await tester.settle();
      expect(find.text('Zaten işaretlenmiş'), findsOneWidget);
      expect(find.text(quicker), findsOneWidget);
      expect(find.text('Kaydedilemedi'), findsNothing);
    },
  );

  testApp('what was said goes away before the next dose', me: 'nermin', (
    tester,
    app,
  ) async {
    await open(tester, app, [_dueNow(), bloodPressure()], path: page);
    await tester.tap(find.text('Aldım'));
    await tester.settle();
    await tester.pump(const Duration(minutes: 1));
    await tester.settle();
    expect(find.text('Aldığını kaydettik'), findsNothing);
    expect(find.text('Sıradaki 21:00'), findsOneWidget);
  });

  testApp(
    'in the largest text both answers stay on the screen',
    (tester, app) async {
      await open(tester, app, [
        _dueNow(),
        _dueNow(id: 'heart', name: 'Kalp ilacı'),
        _dueNow(id: 'iron', name: 'Demir hapı'),
      ], path: page);
      for (final word in ['Aldım', '10 dakika sonra sor']) {
        final button = tester.getRect(find.text(word));
        expect(button.bottom, lessThanOrEqualTo(800 - 36), reason: word);
      }
      await tester.scrollUntilVisible(
        find.text('Demir hapı'),
        60,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Aldım'));
      await tester.settle();
      expect(answers(app), hasLength(3));
    },
    me: 'nermin',
    look: Look.trHuge,
  );
}
