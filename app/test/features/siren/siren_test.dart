import 'package:fambrella/features/siren/data/siren.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../support/app.dart';
import 'siren_samples.dart';

void main() {
  final disc = find.byType(FbHoldButton);

  Finder face(String name) => find.descendant(
    of: find.byType(FbShelter),
    matching: find.bySemanticsLabel(RegExp('^$name')),
  );

  /// What other apps of the phone were asked for.
  List<String> opened(WidgetTester tester) {
    final urls = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.flutter.io/url_launcher'),
      (call) async {
        if (call.method == 'launch') {
          urls.add((call.arguments as Map)['url'] as String);
        }
        return true;
      },
    );
    return urls;
  }

  Future<void> hold(
    WidgetTester tester, [
    Duration time = const Duration(milliseconds: 2100),
  ]) async {
    final finger = await holdDown(tester, disc, time);
    await finger.up();
    await tester.settle();
  }

  group('Whom to ring', () {
    testApp('two seconds ring the phone of whoever was chosen', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      expect(find.text('Zeynep duysun'), findsOneWidget);

      await tester.tap(find.text('Beni ara'));
      await tester.settle();
      await hold(tester, const Duration(milliseconds: 1500));
      expect(app.server.called('POST $sirensPath'), isEmpty);

      await hold(tester);
      expect(app.pressed['memberIds'], ['zeynep']);
      expect(app.pressed['message'], 'Beni ara');
      expect(find.text('Telefona ulaşılıyor'), findsOneWidget);
      expect(find.text('Durdur'), findsOneWidget);

      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();
      expect(find.text('Telefon çalıyor'), findsOneWidget);
    });

    testApp('the title follows the faces', (tester, app) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren());
      await tester.settle();
      expect(find.text('Kim duysun?'), findsOneWidget);
      expect(disc, findsNothing);
      await tester.tap(find.text('Basılı tut'));
      await tester.settle();
      expect(find.text('Önce kimin duyacağını seç'), findsOneWidget);

      await tester.tap(face('Zeynep'));
      await tester.settle();
      await tester.tap(face('Can'));
      await tester.settle();
      expect(find.text('Zeynep ve Can duysun'), findsOneWidget);

      for (final name in ['Mehmet', 'Nermin', 'Kemal']) {
        await tester.tap(face(name));
        await tester.settle();
      }
      expect(find.text('Herkes duysun'), findsOneWidget);
      await tester.tap(face('Can'));
      await tester.settle();
      expect(find.text('Herkes duysun'), findsNothing);
    });

    testApp('own words take the place of a ready reason', (tester, app) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('can'));
      await tester.settle();
      await tester.tap(find.text('Eve gel'));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '  Anahtar sende mi? ');
      await tester.settle();
      await hold(tester);
      expect(app.pressed['message'], 'Anahtar sende mi?');
    });

    testApp('nothing has to be said', (tester, app) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('can'));
      await tester.settle();
      await hold(tester);
      expect(app.pressed['message'], isNull);
    });

    testApp('who does not allow it cannot be chosen, and one reads why', (
      tester,
      app,
    ) async {
      app.server.answer('GET $sirensPath', sirensJson(refusedBy: ['zeynep']));
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      expect(find.text('Kim duysun?'), findsOneWidget);
      expect(find.text('Zeynep buna izin vermiyor'), findsOneWidget);
      expect(disc, findsNothing);

      final urls = opened(tester);
      await tester.tap(face('Zeynep'));
      await tester.settle();
      expect(find.text('Kim duysun?'), findsOneWidget);
      await tester.tap(find.text('Ara'));
      await tester.settle();
      expect(urls.single, startsWith('tel:'));
    });

    testApp('children do not ring each other', (tester, app) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren());
      await tester.settle();
      expect(face('Can'), findsNothing);
      expect(face('Mehmet'), findsOneWidget);
    }, me: 'zeynep');
  });

  group('While it rings', () {
    testApp('Stop is one tap, and the choice is still there', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await tester.tap(find.text('Beni ara'));
      await tester.settle();
      await hold(tester);
      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();

      await tester.tap(find.text('Durdur'));
      await tester.settle();
      final id = app.pressed.str('id');
      expect(app.server.called('POST $sirensPath/$id/stop'), hasLength(1));
      expect(find.text('Zeynep duysun'), findsOneWidget);
      expect(
        tester
            .widgetList<FbChip>(find.byType(FbChip))
            .where((chip) => chip.selected)
            .map((chip) => chip.label),
        ['Beni ara'],
      );
    });

    testApp('Stop without internet says so, and gets there later', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await hold(tester);
      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();
      final stop = 'POST $sirensPath/${app.pressed.str('id')}/stop';

      app.setOnline(false);
      await tester.tap(find.text('Durdur'));
      await tester.settle();
      expect(
        find.text('İnternet yok, siren kendiliğinden susacak'),
        findsOneWidget,
      );
      expect(app.server.called(stop), isEmpty);

      app.setOnline(true);
      await tester.pump(const Duration(seconds: 10));
      await tester.settle();
      expect(app.server.called(stop), hasLength(1));
    });

    testApp('a line above every other page leads back to it', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await hold(tester);
      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();
      expect(find.textContaining('Siren · '), findsNothing);

      app.router.pop();
      await tester.settle();
      expect(find.textContaining('Siren · '), findsOneWidget);

      app.phonesSay({'zeynep': 'answered'});
      await tester.settle();
      await tester.settle();
      expect(find.textContaining('Siren · '), findsNothing);
    });

    testApp('whoever rings somebody can still call for help themselves', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      final ring = find.byType(SosRing);
      final place = tester.getCenter(ring);
      await hold(tester);
      expect(find.text('Durdur'), findsOneWidget);
      // At the same place, although there is no way back while it rings.
      expect(tester.getCenter(ring), place);
      await tester.tap(ring);
      await tester.settle();
      expect(app.path, Links.emergency);
    });

    testApp('a siren that rings already is shown and not sounded again', (
      tester,
      app,
    ) async {
      app.server.answer(
        'GET $sirensPath',
        sirensJson(
          items: [
            sirenJson(to: {'zeynep': 'ringing'}),
          ],
        ),
      );
      await app.open(tester, path: Links.siren());
      await tester.settle();
      expect(find.text('Telefon çalıyor'), findsOneWidget);
      expect(find.textContaining('“Beni ara”'), findsOneWidget);
    });

    testApp('for somebody else it is a new one', (tester, app) async {
      app.server.answer(
        'GET $sirensPath',
        sirensJson(
          items: [
            sirenJson(to: {'zeynep': 'ringing'}),
          ],
        ),
      );
      await app.open(tester, path: Links.siren('can'));
      await tester.settle();
      expect(find.text('Can duysun'), findsOneWidget);
    });
  });

  group('What came of it', () {
    testApp('says who answered, and offers two ways to the others', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      final urls = opened(tester);
      await app.open(tester, path: Links.siren('can'));
      await tester.settle();
      await tester.tap(face('Kemal'));
      await tester.settle();
      await tester.tap(find.text('Beni ara'));
      await tester.settle();
      await hold(tester);
      app.phonesSay({'can': 'answered', 'kemal': 'unreachable'});
      await tester.settle();

      expect(find.text('Can yanıtladı'), findsOneWidget);
      expect(find.text('“Buradayım” dedi'), findsOneWidget);
      expect(find.text('Ulaşılamadı'), findsOneWidget);
      expect(find.text('Durdur'), findsNothing);
      expect(
        find.text('Telefonu 10 dakika içinde bağlanırsa siren yine çalar'),
        findsOneWidget,
      );

      await tester.tap(find.byIcon(FbIcons.phone));
      await tester.tap(find.byIcon(FbIcons.chatText));
      await tester.settle();
      expect(urls.first, startsWith('tel:'));
      expect(urls.last, startsWith('sms:'));
      expect(urls.last, endsWith('body=Beni%20ara'));

      // Once more only for whoever has not answered.
      await hold(tester);
      expect(app.pressed['memberIds'], ['kemal']);
      expect(app.pressed['message'], 'Beni ara');
    });

    testApp('after three rounds nobody has answered', (tester, app) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await hold(tester);
      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();

      await tester.pump(const Duration(seconds: 75));
      await tester.settle();
      expect(find.text('Henüz yanıt yok'), findsOneWidget);
      expect(
        find.text('Yanıt gelmezse siren birazdan tekrar çalar'),
        findsOneWidget,
      );
      await tester.pump(const Duration(seconds: 50));
      await tester.settle();
      expect(find.text('Telefon çalıyor'), findsOneWidget);
      await tester.pump(const Duration(minutes: 3));
      await tester.settle();
      expect(find.text('Yanıt yok'), findsOneWidget);
      expect(find.text('Yanıt vermedi'), findsOneWidget);
      expect(find.byIcon(FbIcons.phone), findsOneWidget);
    });

    testApp('without internet it says at once that nothing rang', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      app.setOnline(false);
      await hold(tester);
      expect(find.text('Siren çalmadı'), findsOneWidget);
      expect(find.text('İnternet yok. Ara veya SMS yaz.'), findsOneWidget);
      expect(find.byIcon(FbIcons.phone), findsOneWidget);
      // A siren that rings an hour later is worse than none.
      expect(app.read(outboxProvider).items, isEmpty);

      app.setOnline(true);
      await tester.settle();
      await hold(tester);
      expect(find.text('Telefona ulaşılıyor'), findsOneWidget);
    });

    testApp('when only the answer was lost, it does not ring twice', (
      tester,
      app,
    ) async {
      app.ringsEverywhere();
      app.server.on('POST $sirensPath', (_) => throw const LostAnswer());
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await hold(tester);
      expect(find.text('Siren çalmadı'), findsOneWidget);
      await hold(tester);
      final ids = {
        for (final call in app.server.called('POST $sirensPath'))
          (call.body! as Json).str('id'),
      };
      expect(ids, hasLength(1));

      // The server has it after all.
      app.phonesSay({'zeynep': 'ringing'});
      await tester.settle();
      expect(find.text('Telefon çalıyor'), findsOneWidget);
    });

    testApp('too many sirens: the words of the server, and the other ways', (
      tester,
      app,
    ) async {
      app.server
        ..answer('GET $sirensPath', sirensJson())
        ..on(
          'POST $sirensPath',
          (_) => throw const FakeError(
            429,
            'rate_limited',
            message: 'Şimdi aramayı dene.',
          ),
        );
      await app.open(tester, path: Links.siren('zeynep'));
      await tester.settle();
      await hold(tester);
      expect(find.text('Siren çalmadı'), findsOneWidget);
      expect(find.text('Şimdi aramayı dene.'), findsOneWidget);
      expect(find.byIcon(FbIcons.chatText), findsOneWidget);
    });
  });

  testApp('on the own phone it rings only after the question', (
    tester,
    app,
  ) async {
    app.ringsEverywhere();
    await app.open(tester, path: Links.siren());
    await tester.settle();
    await tester.tap(find.byIcon(FbIcons.speakerHigh));
    await tester.settle();
    expect(find.text('Kendi telefonunda dene'), findsOneWidget);
    expect(app.phone.alert.calls, isEmpty);
    await tester.tap(find.text('Dene'));
    await tester.settle();
    expect(app.phone.alert.calls, ['testSiren']);
    expect(app.server.called('POST $sirensPath'), isEmpty);
  });

  group('The rounds', () {
    final start = DateTime.utc(2026, 12, 30, 9);
    DateTime after(int minutes, [int seconds = 0]) =>
        start.add(Duration(minutes: minutes, seconds: seconds));
    Siren siren(SirenState state, {DateTime? at}) => Siren(
      id: '1',
      fromId: 'ayse',
      at: start,
      targets: [SirenTarget(memberId: 'can', state: state, at: at ?? start)],
    );
    bool rings(Siren siren, DateTime now) =>
        siren.isRinging(siren.targets.single, now);

    test('a minute each, and again after two and after four', () {
      final it = siren(SirenState.ringing);
      expect(
        [for (var i = 0; i < 7; i++) rings(it, after(i, 30))],
        [true, false, true, false, true, false, false],
      );
      expect(it.isRunning(after(4, 59)), isTrue);
      expect(it.isRunning(after(5)), isFalse);
    });

    test('a phone that comes back late rings for a minute of its own', () {
      final it = siren(SirenState.ringing, at: after(8));
      expect(it.isRunning(after(8, 30)), isTrue);
      expect(it.isRunning(after(9, 1)), isFalse);
    });

    test('nothing rings once it was stopped or answered', () {
      expect(
        siren(SirenState.ringing).stopped(after(0, 10)).isRunning(after(0, 11)),
        isFalse,
      );
      expect(siren(SirenState.answered).isRunning(after(0, 11)), isFalse);
      expect(siren(SirenState.unreachable).isRunning(after(0, 11)), isFalse);
    });

    test('counts from the press, whatever the clock of the server says', () {
      final it = siren(SirenState.ringing, at: after(0, 2)).begunAt(after(20));
      expect(it.isRunning(after(20, 30)), isTrue);
      expect(it.targets.single.at, after(20, 2));
      expect(it.isRunning(after(25)), isFalse);
    });
  });
}
