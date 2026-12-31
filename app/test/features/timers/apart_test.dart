import '../../support/app.dart';
import '../../support/timers.dart';

const _done = 'POST /me/timers/timer/done';

/// A timer goes on when somebody else has taken its owner out of the family, and whoever
/// ends it all is told so before.
void main() {
  Finder button(String label) => find.widgetWithText(FbButton, label);

  Json mine({List<String>? first}) => personalTimerJson(
    timerJson(),
    me: 'ayse',
    first: first,
    people: first ?? const ['mehmet', 'nermin'],
  );

  testApp('without a family it still says whom it tells, and one can end it', (
    tester,
    app,
  ) async {
    app.isOut();
    app.server
      ..personalTimers([mine()])
      ..on(_done, (_) {
        final over = personalTimerJson(
          timerJson(status: 'done', finished: Duration.zero),
          me: 'ayse',
        );
        app.server.personalTimers([over]);
        return over;
      });
    await app.open(tester, path: withoutFamily);
    await tester.settle();

    // The strip under the clock is the way to it, there is no map and no "Bugün".
    await tester.tap(find.textContaining('Güvenlik sayacı ·'));
    await tester.settle();
    expect(app.path, Links.timer('timer'));
    expect(
      find.text('dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır'),
      findsOneWidget,
    );
    await tester.tap(button('İyiyim'));
    await tester.settle();
    expect(app.server.called(_done), hasLength(1));
    expect(find.text('Sayaç kapandı'), findsOneWidget);
    await tester.tap(button('Tamam'));
    await tester.settle();
    expect(app.path, withoutFamily);
    expect(find.textContaining('Güvenlik sayacı ·'), findsNothing);
  });

  testApp('nobody of the chosen is left: the close contacts stand there', (
    tester,
    app,
  ) async {
    app.isOut();
    app.server.personalTimers([
      mine(first: ['kemal']),
    ]);
    await app.open(tester, path: Links.timer('timer'));
    await tester.settle();
    expect(
      find.text('dakika içinde “İyiyim” demezsen Kemal haber alır'),
      findsOneWidget,
    );
  });

  testApp('the same in the family on screen', (tester, app) async {
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(
          who: ['ayse', 'zeynep', 'kemal'],
          change: {
            'ayse': {
              'closeContactIds': ['zeynep'],
            },
          },
        ),
      )
      ..timers([timerJson()]);
    await app.open(tester, path: Links.timer('timer'));
    await tester.settle();
    expect(
      find.text('dakika içinde “İyiyim” demezsen Zeynep haber alır'),
      findsOneWidget,
    );
  });

  testApp('“İyiyim” that waits for the internet outlives the family', (
    tester,
    app,
  ) async {
    app.server
      ..timers([timerJson()])
      ..personalTimers([mine()])
      ..on(_done, (_) => throw const LostAnswer());
    await app.open(tester, path: Links.timer('timer'));
    await tester.settle();
    await tester.tap(button('İyiyim'));
    await tester.settle();
    app.isOut();
    app.server.emit('family.changed');
    await tester.settle();
    await tester.settle();
    final waits = app.read(outboxProvider).items.map((item) => item.path);
    expect(waits, contains('/me/timers/timer/done'));
  });

  testApp('whoever was chosen sees where they are, also without a family', (
    tester,
    app,
  ) async {
    app.isOut();
    app.server.personalTimers([
      personalTimerJson(
        timerJson(
          of: 'zeynep',
          tells: ['ayse', 'mehmet'],
          started: const Duration(minutes: 33),
          alerted: const Duration(minutes: 1),
          told: [
            toldJson('ayse', const Duration(minutes: 1)),
            toldJson('mehmet', const Duration(minutes: 1)),
          ],
        ),
        me: 'ayse',
        people: ['ayse', 'mehmet'],
        point: {
          'lat': 41.0,
          'lng': 29.0,
          'acc': 12,
          'at': ago(const Duration(minutes: 2)),
        },
        place: 'Moda, Kadıköy',
      ),
    ]);
    await app.open(tester, path: withoutFamily);
    await tester.settle();
    await tester.tap(find.text('Zeynep yanıt vermiyor'));
    await tester.settle();
    expect(app.path, Links.timer('timer'));
    expect(find.text('Moda, Kadıköy'), findsOneWidget);
    // Seen a minute before they were told, so it stands above that.
    expect(
      tester.getTopLeft(find.text('Moda, Kadıköy')).dy,
      lessThan(tester.getTopLeft(find.text('Sen ve Mehmet haber aldınız')).dy),
    );
    expect(button('Ara'), findsOneWidget);
    expect(button(app.l10n.sosDirections), findsOneWidget);
    // There is no map with them on it.
    expect(button('Haritada göster'), findsNothing);
  });

  testApp('a position from before the time was up stands above that', (
    tester,
    app,
  ) async {
    app.isOut();
    app.server.personalTimers([
      personalTimerJson(
        timerJson(
          of: 'zeynep',
          tells: ['ayse'],
          started: const Duration(minutes: 33),
          alerted: const Duration(minutes: 1),
          told: [toldJson('ayse', const Duration(minutes: 1))],
        ),
        me: 'ayse',
        people: ['ayse'],
        point: {
          'lat': 41.0,
          'lng': 29.0,
          'acc': 12,
          'at': ago(const Duration(minutes: 20)),
        },
        place: 'Moda, Kadıköy',
      ),
    ]);
    await app.open(tester, path: Links.timer('timer'));
    await tester.settle();
    double top(String text) => tester.getTopLeft(find.text(text)).dy;
    expect(top('Moda, Kadıköy'), greaterThan(top('Sayacı başlattı')));
    expect(top('Moda, Kadıköy'), lessThan(top('Süre doldu')));
  });

  testApp('one in the family on screen needs no strip', (tester, app) async {
    app.server
      ..timers([timerJson()])
      ..personalTimers([mine()]);
    await app.open(tester, path: Links.settings);
    await tester.settle();
    expect(find.textContaining('Güvenlik sayacı ·'), findsNothing);
  });

  group('before it ends by their own hand, the page says so:', () {
    const sentence = 'Güvenlik sayacın da kapanır, kimseye haber verilmez.';

    Future<void> press(WidgetTester tester, String label) async {
      await tester.ensureVisible(find.text(label).last);
      await tester.tap(find.text(label).last);
      await tester.settle();
    }

    testApp('leaving', (tester, app) async {
      final me = personalTimerJson(timerJson(of: 'mehmet'), me: 'mehmet');
      app.server.personalTimers([me]);
      await app.open(tester, path: Links.family);
      await tester.settle();
      await tester.tap(find.byTooltip(app.l10n.coreMore));
      await tester.settle();
      await press(tester, 'Aileden ayrıl');
      expect(find.textContaining(sentence), findsOneWidget);
    }, me: 'mehmet');

    testApp('leaving while the timer of somebody else runs says nothing', (
      tester,
      app,
    ) async {
      app.server.personalTimers([
        personalTimerJson(timerJson(alerted: Duration.zero), me: 'mehmet'),
      ]);
      await app.open(tester, path: Links.family);
      await tester.settle();
      await tester.tap(find.byTooltip(app.l10n.coreMore));
      await tester.settle();
      await press(tester, 'Aileden ayrıl');
      expect(find.textContaining(sentence), findsNothing);
    }, me: 'mehmet');

    testApp('deleting the family', (tester, app) async {
      app.server.personalTimers([mine()]);
      await app.open(tester, path: Links.family);
      await tester.settle();
      await tester.tap(find.byTooltip(app.l10n.coreMore));
      await tester.settle();
      await press(tester, 'Aileyi sil');
      expect(find.textContaining(sentence), findsOneWidget);
    });

    testApp('deleting the account, also without a family', (tester, app) async {
      app.isOut();
      app.server.personalTimers([mine()]);
      await app.open(tester, path: '${Links.settings}/delete');
      await tester.settle();
      expect(find.text(app.l10n.timersEndsPoint), findsOneWidget);
    });

    testApp('deleting the account without a timer', (tester, app) async {
      await app.open(tester, path: '${Links.settings}/delete');
      await tester.settle();
      expect(find.text(app.l10n.timersEndsPoint), findsNothing);
    });
  });
}
