import 'package:flutter/material.dart';

import '../../support/app.dart';

const _id = 'question';
const _answer = 'POST $familyPath/checkins/$_id/answer';

/// Somebody asks Ayşe, who holds this phone. Mehmet is her close contact.
void main() {
  Json toMe({
    String kind = 'ask',
    List<String> from = const ['mehmet'],
    String? note,
    Duration asked = const Duration(minutes: 3),
    Duration? quiet,
    String state = 'open',
    String? endedBy,
    Duration? ended,
    String? answer,
    String? closedBy,
    List<Json> told = const [],
  }) => checkinJson(
    kind: kind,
    from: from,
    to: 'ayse',
    note: note,
    asked: asked,
    quiet: quiet,
    shown: asked,
    first: const ['mehmet'],
    state: state,
    endedBy: endedBy,
    ended: ended,
    answer: answer,
    closedBy: closedBy,
    told: told,
  );

  /// The server keeps what the phone says.
  void takesAnswers(TestApp app, {List<Json> helpers = const []}) =>
      app.server.on(_answer, (request) {
        final body = request.body! as Json;
        final answered = toMe(
          state: body['answer'] as String,
          endedBy: 'answer',
          ended: Duration.zero,
          answer: body['note'] as String?,
          told: body['answer'] == 'help' ? helpers : const [],
        );
        app.server.checkins([answered]);
        return answered;
      });

  Future<void> open(WidgetTester tester, TestApp app) async {
    await app.open(tester, path: Links.checkin(_id));
    await tester.settle();
  }

  testApp('"İyiyim", and then a few words', (tester, app) async {
    app.server.checkins([toMe()]);
    takesAnswers(app);
    await open(tester, app);
    expect(find.text('Nasılsın?'), findsOneWidget);
    expect(find.text('Mehmet 3 dakikadır yanıt bekliyor'), findsOneWidget);

    await tester.tap(find.text('İyiyim'));
    await tester.settle();
    final said = app.server.called(_answer).single.body! as Json;
    expect(said, containsPair('answer', 'ok'));
    expect(find.text('Mehmet haber aldı'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'Mutfaktaydım, duymadım');
    await tester.pump();
    await tester.tap(find.text('Gönder'));
    await tester.settle();
    expect(
      app.server.called(_answer).last.body,
      containsPair('note', 'Mutfaktaydım, duymadım'),
    );
    expect(find.text('“Mutfaktaydım, duymadım”'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    await tester.tap(find.text('Tamam'));
    await tester.settle();
    expect(app.path, Links.home);
  });

  testApp('without internet nobody is said to know it before they do', (
    tester,
    app,
  ) async {
    app.server.checkins([toMe()]);
    takesAnswers(app);
    await open(tester, app);
    app.setOnline(false);
    await tester.settle();
    await tester.tap(find.text('İyiyim'));
    await tester.settle();
    expect(find.text('Mehmet henüz haber almadı'), findsOneWidget);
    expect(
      find.text('Yanıtın internet gelince kendiliğinden gider'),
      findsOneWidget,
    );
    app.setOnline(true);
    await tester.pump(const Duration(seconds: 5));
    await tester.settle();
    expect(find.text('Mehmet haber aldı'), findsOneWidget);
    expect(app.server.called(_answer), hasLength(1));
  });

  testApp('a slow answer keeps the button busy, but not for long', (
    tester,
    app,
  ) async {
    app.server
      ..checkins([toMe()])
      ..on(_answer, (_) async {
        await Future<void>.delayed(const Duration(seconds: 3));
        final ok = toMe(state: 'ok', endedBy: 'answer', ended: Duration.zero);
        app.server.checkins([ok]);
        return ok;
      });
    await open(tester, app);
    await tester.tap(find.text('İyiyim'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Yardım lazım'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 1500));
    await tester.settle();
    expect(find.text('Mehmet henüz haber almadı'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
    await tester.settle();
    expect(find.text('Mehmet haber aldı'), findsOneWidget);
  });

  testApp('"Yardım lazım": who knows it, calling them, and an SOS', (
    tester,
    app,
  ) async {
    app.server.checkins([toMe()]);
    takesAnswers(
      app,
      helpers: [
        toldJson('mehmet', Duration.zero, reached: Duration.zero),
        toldJson('nermin', Duration.zero),
      ],
    );
    await open(tester, app);
    await tester.tap(find.text('Yardım lazım'));
    await tester.settle();
    expect(app.server.called(_answer).single.body, {'answer': 'help'});
    expect(find.text('Yardım istedin'), findsWidgets);
    expect(find.text('Telefonu çaldı, 09:41'), findsOneWidget);
    expect(find.text('Telefonuna henüz ulaşmadı'), findsOneWidget);
    expect(find.bySemanticsLabel('Ara: Mehmet'), findsOneWidget);

    await tester.tap(find.text('SOS başlat'));
    await tester.settle();
    expect(app.phone.alert.calls, ['startSos sos']);
    expect(app.path, Links.sos('sos-1'));
  });

  testApp('"İyiyim" takes "Yardım lazım" back', (tester, app) async {
    app.server.checkins([toMe()]);
    takesAnswers(app, helpers: [toldJson('mehmet', Duration.zero)]);
    await open(tester, app);
    await tester.tap(find.text('Yardım lazım'));
    await tester.settle();
    await tester.tap(find.text('İyiyim'));
    await tester.settle();
    expect(find.text('Mehmet haber aldı'), findsOneWidget);
    expect(find.text('Yardım istedin'), findsNothing);
  });

  testApp('nobody who asks for help is left with an error', (
    tester,
    app,
  ) async {
    app.server
      ..checkins([toMe()])
      ..on(_answer, (_) => throw const FakeError(410, 'gone'));
    await open(tester, app);
    await tester.tap(find.text('Yardım lazım'));
    await tester.settle();
    expect(app.phone.alert.calls, ['startSos sos']);
    expect(app.path, Links.sos('sos-1'));
  });

  testApp('while "Yardım lazım" is on its way the page stays', (
    tester,
    app,
  ) async {
    app.server
      ..checkins([toMe()])
      ..on(_answer, (_) async {
        await Future<void>.delayed(const Duration(seconds: 3));
        final help = toMe(
          state: 'help',
          endedBy: 'answer',
          ended: Duration.zero,
        );
        app.server.checkins([help]);
        return help;
      });
    await open(tester, app);
    await tester.tap(find.text('Yardım lazım'));
    await tester.pump(const Duration(seconds: 1));
    await tester.binding.handlePopRoute();
    await tester.settle();
    expect(app.path, Links.checkin(_id));
    await tester.pump(const Duration(seconds: 3));
    await tester.settle();
    expect(find.text('Yardım istedin'), findsWidgets);
    expect(find.text('Yakınlarına haber veriyoruz'), findsOneWidget);
  });

  testApp('nobody in particular asks: since when nothing moved', (
    tester,
    app,
  ) async {
    app.server.checkins([
      toMe(
        kind: 'inactivity',
        from: const [],
        quiet: const Duration(hours: 1, minutes: 31),
      ),
    ]);
    await open(tester, app);
    expect(find.text('İyi misin?'), findsOneWidget);
    expect(
      find.text('Saat 08:10 sonrasında hiç hareket görmedik'),
      findsOneWidget,
    );

    app.server.checkins([
      toMe(
        kind: 'inactivity',
        from: const [],
        quiet: const Duration(hours: 13),
      ),
    ]);
    app.server.emit('checkin.changed', {'id': _id, 'memberId': 'ayse'});
    await tester.settle();
    expect(find.text('Bugün hiç hareket görmedik'), findsOneWidget);
  });

  testApp('the question goes away by itself while I look at it', (
    tester,
    app,
  ) async {
    app.server.checkins([
      toMe(kind: 'inactivity', from: const [], quiet: const Duration(hours: 5)),
    ]);
    await open(tester, app);
    app.server.checkins([
      toMe(
        kind: 'inactivity',
        from: const [],
        state: 'ok',
        endedBy: 'activity',
        ended: Duration.zero,
      ),
    ]);
    app.server.emit('checkin.changed', {'id': _id, 'memberId': 'ayse'});
    await tester.settle();
    expect(find.text('Yanıt vermene gerek kalmadı'), findsOneWidget);
    expect(find.text('Telefonunu kullanınca soru kapandı.'), findsOneWidget);
    expect(find.text('İyiyim'), findsNothing);
  });

  testApp('for a day one can still answer a question that was taken back', (
    tester,
    app,
  ) async {
    app.server.checkins([
      toMe(
        state: 'cancelled',
        endedBy: 'withdrawn',
        ended: const Duration(minutes: 1),
        closedBy: 'mehmet',
      ),
    ]);
    takesAnswers(app);
    await open(tester, app);
    expect(find.text('Mehmet soruyu geri aldı'), findsOneWidget);
    await tester.tap(find.text('Yardım lazım'));
    await tester.settle();
    expect(app.server.called(_answer).single.body, {'answer': 'help'});
    expect(find.text('Yardım istedin'), findsWidgets);
  });

  testApp('after a day nobody listens there any more', (tester, app) async {
    app.server.checkins([
      toMe(
        asked: const Duration(hours: 40),
        state: 'expired',
        ended: const Duration(hours: 28),
      ),
    ]);
    await open(tester, app);
    expect(find.text('Soru kapandı'), findsOneWidget);
    expect(find.text('İyiyim'), findsNothing);
    expect(find.text('Yardım lazım'), findsNothing);
  });

  group('in the big-button mode the page came by itself', () {
    void simple(TestApp app) {
      app.settings
        ..set('user.simple', 'on')
        ..set('user.simple.intro', 'done');
      app.server.answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {'simpleMode': true},
          },
        ),
      );
    }

    /// The big buttons open it.
    Future<void> comeUp(WidgetTester tester, TestApp app) async {
      await app.open(tester, path: Links.simple);
      await tester.settle();
      expect(app.path, Links.checkin(_id));
      expect(find.text('Nasılsın?'), findsOneWidget);
    }

    testApp('and goes by itself after "İyiyim"', (tester, app) async {
      app.server.checkins([toMe()]);
      takesAnswers(app);
      simple(app);
      await comeUp(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Mehmet haber aldı'), findsOneWidget);
      // Nothing to type for somebody who wants large buttons.
      expect(find.byType(TextField), findsNothing);
      await tester.pump(const Duration(seconds: 4));
      await tester.settle();
      expect(app.path, Links.simple);
    });

    testApp('a screen reader gets the time to say it', (tester, app) async {
      app.server.checkins([toMe()]);
      takesAnswers(app);
      simple(app);
      await comeUp(tester, app);
      tester.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(accessibleNavigation: true);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      await tester.pump(const Duration(seconds: 5));
      expect(app.path, Links.checkin(_id));
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(app.path, Links.simple);
    });

    testApp('but not after "Yardım lazım"', (tester, app) async {
      app.server.checkins([toMe()]);
      takesAnswers(app, helpers: [toldJson('mehmet', Duration.zero)]);
      simple(app);
      await comeUp(tester, app);
      await tester.tap(find.text('Yardım lazım'));
      await tester.settle();
      await tester.pump(const Duration(seconds: 20));
      await tester.settle();
      expect(app.path, Links.checkin(_id));
      expect(find.text('SOS başlat'), findsOneWidget);
    });
  });
}
