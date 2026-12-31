import 'package:flutter/material.dart';

import '../../support/app.dart';
import '../../support/timers.dart';

final _off = {'presence': presenceJson('paused', off: true)};
const _list = '$familyPath/timers';
const _start = 'POST $_list';
const _done = 'POST /me/timers/timer/done';
const _more = 'POST /me/timers/timer/extend';

/// Ayşe holds this phone. Her close contact is Mehmet unless a test says otherwise.
void main() {
  /// As the calls by person answer, which every button uses.
  Json byPerson(Json timer) => personalTimerJson(timer, me: 'ayse');

  Future<void> open(
    WidgetTester tester,
    TestApp app, {
    String path = '/timers',
  }) async {
    await app.open(tester, path: path);
    await tester.settle();
  }

  Finder button(String label) => find.widgetWithText(FbButton, label);

  group('starting', () {
    testApp('one tap, and the title has said what will happen', (
      tester,
      app,
    ) async {
      Json? body;
      app.server.on(_start, (request) {
        body = request.body! as Json;
        final timer = timerJson(
          id: body!['id'] as String,
          tells: body!.strings('alertIds'),
          note: body!['note'] as String?,
          started: Duration.zero,
        );
        app.server.timers([timer]);
        return timer;
      });
      await open(tester, app);
      expect(
        find.text('30 dakika içinde “İyiyim” demezsen Mehmet haber alır'),
        findsOneWidget,
      );
      await tester.enterText(find.byType(TextField), 'Eve yürüyorum');
      await tester.tap(button('Başlat'));
      await tester.settle();
      expect(body, containsPair('minutes', 30));
      expect(body, containsPair('alertIds', ['mehmet']));
      expect(body, containsPair('note', 'Eve yürüyorum'));
      expect(find.text('30'), findsOneWidget);
      expect(find.text('Eve yürüyorum'), findsOneWidget);
      expect(button('Başlat'), findsNothing);
    });

    testApp('the sentence follows whom and how long', (tester, app) async {
      await open(tester, app);
      await tester.tap(find.text('15 dk'));
      await tester.settle();
      expect(
        find.text('15 dakika içinde “İyiyim” demezsen Mehmet haber alır'),
        findsOneWidget,
      );
      // I am not one of those who can be told.
      expect(find.bySemanticsLabel(RegExp('Ayşe')), findsNothing);
      await tester.tap(find.bySemanticsLabel(RegExp('^Nermin')));
      await tester.settle();
      expect(
        find.text(
          '15 dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır',
        ),
        findsOneWidget,
      );
      await tester.tap(find.bySemanticsLabel(RegExp('^Nermin')));
      await tester.settle();
      await tester.tap(find.bySemanticsLabel(RegExp('^Mehmet')));
      await tester.settle();
      expect(
        find.text('15 dakika içinde “İyiyim” demezsen kim haber alsın?'),
        findsOneWidget,
      );
      expect(tester.widget<FbButton>(button('Başlat')).onPressed, isNull);
    });

    testApp('nobody relies on somebody whose app is off', (tester, app) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(change: {'mehmet': _off}),
      );
      await open(tester, app);
      expect(
        find.text('30 dakika içinde “İyiyim” demezsen kim haber alsın?'),
        findsOneWidget,
      );
      expect(find.text('Mehmet haber alamaz'), findsOneWidget);
      expect(find.text('Fambrella telefonunda kapalı'), findsOneWidget);
      expect(find.bySemanticsLabel('Ara: Mehmet'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'^Mehmet$')), findsNothing);
      await tester.tap(find.bySemanticsLabel(RegExp('^Nermin')));
      await tester.settle();
      expect(
        find.text('30 dakika içinde “İyiyim” demezsen Nermin haber alır'),
        findsOneWidget,
      );
    });

    testApp('three of them are one sentence', (tester, app) async {
      app.server.answer(
        'GET $familyPath',
        familyJson(change: {'can': _off, 'mehmet': _off, 'zeynep': _off}),
      );
      await open(tester, app);
      expect(find.textContaining('haber alamaz'), findsNothing);
      expect(
        find.textContaining('burada yok: Fambrella telefonlarında kapalı.'),
        findsOneWidget,
      );
    });

    testApp('without internet it says that nothing runs', (tester, app) async {
      await open(tester, app);
      app.setOnline(false);
      await tester.settle();
      await tester.tap(button('Başlat'));
      await tester.settle();
      expect(find.text('Süre başlamadı, bağlantı yok'), findsOneWidget);
      expect(button('Başlat'), findsOneWidget);
      // It never goes out later by itself: nobody would know of it.
      app.setOnline(true);
      await tester.pump(const Duration(minutes: 5));
      expect(app.server.called(_start), isEmpty);
    });

    testApp('an answer that got lost: tried again it is the same one', (
      tester,
      app,
    ) async {
      app.server.on(_start, (_) => throw const FakeError(500, 'internal'));
      await open(tester, app);
      await tester.tap(button('Başlat'));
      await tester.settle();
      await tester.tap(button('Başlat'));
      await tester.settle();
      final ids = {
        for (final one in app.server.called(_start)) (one.body! as Json)['id'],
      };
      expect(ids, hasLength(1));
    });

    testApp('one runs that was started on another phone: here it is', (
      tester,
      app,
    ) async {
      await open(tester, app);
      app.server
        ..timers([timerJson()])
        ..on(
          _start,
          (_) => throw const FakeError(
            409,
            'conflict',
            message: 'Bir sayacın zaten çalışıyor.',
            details: {'timerId': 'timer'},
          ),
        );
      await tester.tap(button('Başlat'));
      await tester.settle();
      expect(find.text('24'), findsOneWidget);
    });

    testApp('alone in the family there is nobody to tell', (tester, app) async {
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
      await open(tester, app);
      expect(find.text('Haber verecek kimse yok'), findsOneWidget);
      expect(button('Başlat'), findsNothing);
      expect(button('Davet et'), findsOneWidget);
    });
  });

  group('running', () {
    testApp('counts whole minutes, then says that the time is up', (
      tester,
      app,
    ) async {
      app.server.timers([timerJson()]);
      await open(tester, app);
      expect(find.text('24'), findsOneWidget);
      expect(
        find.text(
          'dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır',
        ),
        findsOneWidget,
      );
      await tester.pump(const Duration(minutes: 1));
      await tester.settle();
      expect(find.text('23'), findsOneWidget);
      // The server may be late or out of reach: the page goes on by itself.
      await tester.pump(const Duration(minutes: 23));
      await tester.settle();
      expect(find.text('Süre doldu'), findsOneWidget);
      expect(find.text('sonra Mehmet ve Nermin haber alacak'), findsOneWidget);
      expect(find.textContaining(RegExp(r'^1:5\d$')), findsOneWidget);
      await tester.pump(const Duration(minutes: 2));
      await tester.settle();
      expect(find.text('Süre doldu, haber veriyoruz'), findsWidgets);
      expect(find.text('Telefonuna henüz ulaşmadı'), findsNWidgets(2));
    });

    testApp('"İyiyim" ends it and the reminder of the phone', (
      tester,
      app,
    ) async {
      app.server
        ..timers([timerJson()])
        ..on(_done, (_) {
          final over = timerJson(status: 'done', finished: Duration.zero);
          app.server.timers([over]);
          return byPerson(over);
        });
      await open(tester, app);
      await tester.tap(button('İyiyim'));
      await tester.settle();
      expect(app.server.called(_done), hasLength(1));
      expect(app.phone.core.calls, contains('reminderDone timer:timer'));
      expect(find.text('Sayaç kapandı'), findsOneWidget);
      await tester.tap(button('Tamam'));
      await tester.settle();
      expect(app.path, Links.home);
    });

    testApp('"İyiyim" without internet: until when it still is in time', (
      tester,
      app,
    ) async {
      app.server
        ..timers([timerJson()])
        ..answer(
          _done,
          byPerson(timerJson(status: 'done', finished: Duration.zero)),
        );
      await open(tester, app);
      app.setOnline(false);
      await tester.settle();
      await tester.tap(button('İyiyim'));
      await tester.settle();
      expect(find.text('“İyiyim” henüz gitmedi'), findsOneWidget);
      expect(
        find.text(
          'İnternet saat 10:07 olmadan gelmezse Mehmet ve Nermin haber alır',
        ),
        findsOneWidget,
      );
      expect(find.text('Sayaç kapandı'), findsNothing);

      app.server.timers(const []);
      app.setOnline(true);
      await tester.settle();
      await tester.pump(const Duration(seconds: 5));
      await tester.settle();
      expect(app.server.called(_done), hasLength(1));
      expect(find.text('Sayaç kapandı'), findsOneWidget);
    });

    testApp('15 minutes more, once for one end', (tester, app) async {
      app.server
        ..timers([timerJson()])
        ..on(_more, (_) {
          app.server.timers([timerJson(minutes: 45)]);
          return byPerson(timerJson(minutes: 45));
        });
      await open(tester, app);
      await tester.tap(button('15 dakika daha'));
      await tester.settle();
      expect(find.text('39'), findsOneWidget);
      final body = app.server.called(_more).single.body! as Json;
      expect(body['minutes'], 15);
      expect(body['endsAt'], timerJson()['endsAt']);
    });

    testApp('15 minutes more without internet changes nothing', (
      tester,
      app,
    ) async {
      app.server.timers([timerJson()]);
      await open(tester, app);
      app.setOnline(false);
      await tester.settle();
      await tester.tap(button('15 dakika daha'));
      await tester.settle();
      expect(find.text('İnternet bağlantısı yok'), findsWidgets);
      expect(find.text('24'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });

    testApp('ended on another phone it ends here', (tester, app) async {
      app.server.timers([timerJson()]);
      await open(tester, app);
      app.server
        ..timers(const [])
        ..emit('timer.changed', {'id': 'timer', 'memberId': 'ayse'});
      await tester.settle();
      expect(find.text('Sayaç kapandı'), findsOneWidget);
    });

    testApp('a note is cut at its end, whatever the app speaks', (
      tester,
      app,
    ) async {
      app.server.timers([timerJson(note: 'مشي إلى البيت')]);
      await open(tester, app);
      TextDirection? direction(String note) =>
          tester.widget<Text>(find.text(note)).textDirection;
      expect(direction('مشي إلى البيت'), TextDirection.rtl);
      app.server
        ..timers([timerJson(note: '10 km koşu')])
        ..emit('timer.changed', {'id': 'timer', 'memberId': 'ayse'});
      await tester.settle();
      expect(direction('10 km koşu'), TextDirection.ltr);
    });

    testApp('long ones count in hours', (tester, app) async {
      app.server.timers([timerJson(minutes: 111)]);
      await open(tester, app);
      expect(find.text('1:45'), findsOneWidget);
      expect(
        find.text('saat içinde “İyiyim” demezsen Mehmet ve Nermin haber alır'),
        findsOneWidget,
      );
    });
  });

  for (final (how, by) in const [
    ('fast', Duration(minutes: 10)),
    ('slow', Duration(minutes: -10)),
  ]) {
    group('on a phone ten minutes $how', () {
      testApp('it counts, asks and tells when the server does', (
        tester,
        app,
      ) async {
        app
          ..phoneIsOffBy = by
          ..phone.core.setClockAhead(-by);
        app.server.timers([timerJson()]);
        await open(tester, app);
        expect(find.text('24'), findsOneWidget);
        await tester.pump(const Duration(minutes: 23));
        await tester.settle();
        expect(find.text('1'), findsOneWidget);
        expect(find.text('Süre doldu'), findsNothing);
        await tester.pump(const Duration(minutes: 1));
        await tester.settle();
        expect(find.text('Süre doldu'), findsOneWidget);
        expect(find.textContaining(RegExp(r'^1:5\d$')), findsOneWidget);
        await tester.pump(const Duration(minutes: 2));
        await tester.settle();
        expect(find.text('Süre doldu, haber veriyoruz'), findsWidgets);
      });

      testApp('also without internet, as its reminder does', (
        tester,
        app,
      ) async {
        app
          ..phoneIsOffBy = by
          ..phone.core.setClockAhead(-by);
        app.server.timers([timerJson()]);
        await open(tester, app);
        app.setOnline(false);
        await tester.pump(const Duration(minutes: 1));
        await tester.settle();
        expect(find.text('23'), findsOneWidget);
        await tester.tap(button('İyiyim'));
        await tester.settle();
        expect(
          find.text(
            'İnternet saat 10:07 olmadan gelmezse Mehmet ve Nermin haber alır',
          ),
          findsOneWidget,
        );
      });

      testApp('it is right as soon as the server has said the time', (
        tester,
        app,
      ) async {
        app.phoneIsOffBy = by;
        app.server.timers([timerJson()]);
        await open(tester, app);
        expect(find.text('24'), findsNothing);
        app.phone.core.setClockAhead(-by);
        await tester.pump(const Duration(seconds: 1));
        await tester.settle();
        expect(find.text('24'), findsOneWidget);
        // And when somebody puts the phone right while the page is open.
        app
          ..phoneIsOffBy = Duration.zero
          ..phone.core.setClockAhead(Duration.zero);
        await tester.pump(const Duration(seconds: 1));
        await tester.settle();
        expect(find.text('24'), findsOneWidget);
      });

      testApp('home does not ask too early or too late', (tester, app) async {
        app
          ..phoneIsOffBy = by
          ..phone.core.setClockAhead(-by);
        app.server.timers([timerJson()]);
        await open(tester, app, path: Links.home);
        expect(find.text('Süre doldu'), findsNothing);
        app.server.timers([timerJson(started: const Duration(minutes: 31))]);
        app.server.emit('timer.changed', {'id': 'timer', 'memberId': 'ayse'});
        await tester.settle();
        expect(find.text('Süre doldu'), findsOneWidget);
      });
    });
  }

  testApp('others were told: who has it, and "İyiyim" tells all of them', (
    tester,
    app,
  ) async {
    app.server
      ..timers([
        timerJson(
          started: const Duration(minutes: 33),
          alerted: const Duration(minutes: 1),
          told: [
            toldJson(
              'mehmet',
              const Duration(minutes: 1),
              reached: const Duration(minutes: 1),
            ),
            toldJson('nermin', const Duration(minutes: 1)),
          ],
        ),
      ])
      ..on(_done, (_) {
        final over = timerJson(
          status: 'done',
          finished: Duration.zero,
          told: [toldJson('mehmet', const Duration(minutes: 1))],
        );
        app.server.timers([over]);
        return byPerson(over);
      });
    await open(tester, app, path: Links.timer('timer'));
    expect(find.text('Süre doldu, haber veriyoruz'), findsWidgets);
    expect(find.text('Telefonu çaldı, 09:40'), findsOneWidget);
    expect(find.text('Telefonuna henüz ulaşmadı'), findsOneWidget);
    await tester.tap(button('İyiyim'));
    await tester.settle();
    expect(find.text('Sayaç kapandı'), findsOneWidget);
    expect(
      find.text('Haber verdiklerimize iyi olduğunu söyledik'),
      findsOneWidget,
    );
  });

  group('of somebody else', () {
    Json theirs({String? status, Duration? finished}) => timerJson(
      of: 'zeynep',
      tells: ['ayse', 'mehmet'],
      started: const Duration(minutes: 33),
      alerted: const Duration(minutes: 1),
      status: status,
      finished: finished,
      told: [
        toldJson('ayse', const Duration(minutes: 1), reached: Duration.zero),
        toldJson('mehmet', const Duration(minutes: 1)),
      ],
    );

    testApp('says what is known, and calling comes first', (tester, app) async {
      app.server.timers([theirs()]);
      await open(tester, app, path: Links.timer('timer'));
      expect(find.text('Zeynep yanıt vermiyor'), findsWidgets);
      expect(find.text('“Eve yürüyorum”'), findsOneWidget);
      expect(find.text('Sen ve Mehmet haber aldınız'), findsOneWidget);
      // His name is there twice, a face alone on a third line says nothing more.
      expect(find.byType(FbAvatarStack), findsNothing);
      expect(find.text('Mehmet: telefonuna henüz ulaşmadı'), findsOneWidget);
      expect(button('Ara'), findsOneWidget);
      expect(button('Haritada göster'), findsOneWidget);
      // Only she can say that she is well.
      expect(button('İyiyim'), findsNothing);
    });

    testApp('all is well: nothing left to do', (tester, app) async {
      app.server.timers([theirs()]);
      await open(tester, app, path: Links.timer('timer'));
      app.server
        ..timers([theirs(status: 'done', finished: Duration.zero)])
        ..emit('timer.changed', {'id': 'timer', 'memberId': 'zeynep'});
      await tester.settle();
      expect(find.text('Zeynep iyi'), findsWidgets);
      expect(button('Ara'), findsNothing);
    });

    testApp('whoever may not see it sees that it is gone', (tester, app) async {
      app.server.on(
        'GET $_list/timer',
        (_) => throw const FakeError(404, 'not_found'),
      );
      await open(tester, app, path: Links.timer('timer'));
      expect(find.byType(FbGone), findsOneWidget);
    });

    testApp('stands on home, and my own stays quiet there', (
      tester,
      app,
    ) async {
      app.server.timers([timerJson(id: 'mine'), theirs()]);
      await open(tester, app, path: Links.home);
      expect(find.text('Zeynep yanıt vermiyor'), findsOneWidget);
      expect(find.text('Süre doldu'), findsNothing);
      await tester.tap(find.text('Zeynep yanıt vermiyor'));
      await tester.settle();
      expect(app.path, Links.timer('timer'));
    });
  });

  testApp('mine is up: home asks, and one tap answers', (tester, app) async {
    app.server
      ..timers([timerJson(started: const Duration(minutes: 31))])
      ..on(_done, (_) {
        app.server.timers(const []);
        return byPerson(timerJson(status: 'done', finished: Duration.zero));
      });
    await open(tester, app, path: Links.home);
    expect(find.text('Süre doldu'), findsOneWidget);
    await tester.tap(button('İyiyim'));
    await tester.settle();
    expect(app.server.called(_done), hasLength(1));
    expect(find.text('Süre doldu'), findsNothing);
    expect(find.text('Sayaç kapandı'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
  });

  test('the phases follow the clock and the server', () {
    final timer = SafetyTimer.fromJson(timerJson());
    TimerPhase at(int seconds) =>
        timer.phaseAt(timer.endsAt.add(Duration(seconds: seconds)));
    expect(at(-1), TimerPhase.running);
    expect(at(0), TimerPhase.due);
    expect(at(119), TimerPhase.due);
    expect(at(120), TimerPhase.alerted);
    // The server is ahead of this clock.
    final told = SafetyTimer.fromJson(timerJson(alerted: Duration.zero));
    expect(told.phaseAt(told.startedAt), TimerPhase.alerted);
    expect(
      timer.minutesLeft(timer.endsAt.subtract(const Duration(seconds: 61))),
      2,
    );
    expect(
      timer.minutesLeft(timer.endsAt.subtract(const Duration(seconds: 1))),
      1,
    );
  });
}
