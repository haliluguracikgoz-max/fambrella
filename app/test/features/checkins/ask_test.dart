import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/features/checkins/checkins_module.dart';
import 'package:fambrella/features/checkins/data/paths.dart';
import 'package:flutter/material.dart' show SnackBar, Text;

import '../../support/app.dart';
import '../sos/sos_samples.dart';

const _ask = 'POST $familyPath/checkins';
const _of = '$familyPath/checkins/question';

/// Ayşe holds the phone and wants to know how somebody is.
void main() {
  final toKemal = checkinJson(asked: Duration.zero, first: ['mehmet']);

  testApp('one tap asks, and the page tells what becomes of it', (
    tester,
    app,
  ) async {
    app.server.on(_ask, (_) {
      app.server.checkins([toKemal]);
      return listToJson([toKemal]);
    });
    await app.open(tester, path: askPath('kemal'));
    await tester.settle();
    final sent = app.server.called(_ask).single.body! as Json;
    expect(sent['memberIds'], ['kemal']);
    expect(sent['id'], isNotEmpty);
    expect(find.text('Kemal henüz yanıt vermedi'), findsWidgets);
    expect(find.text('Sordun, telefonuna henüz ulaşmadı'), findsOneWidget);
    expect(find.text('Mehmet haber alacak'), findsOneWidget);

    app.server.checkins([
      checkinJson(
        asked: Duration.zero,
        shown: Duration.zero,
        state: 'ok',
        endedBy: 'answer',
        ended: Duration.zero,
        answer: 'Mutfaktaydım',
      ),
    ]);
    app.server.emit('checkin.changed', {'id': 'question', 'memberId': 'kemal'});
    await tester.settle();
    expect(find.text('Kemal iyi'), findsWidgets);
    expect(find.text('“Mutfaktaydım”'), findsOneWidget);
    // Nothing left to do, and nothing that still comes.
    expect(find.text('Ara'), findsNothing);
    expect(find.text('Mehmet haber alacak'), findsNothing);
  });

  testApp('a refusal does not take the place of a call for help', (
    tester,
    app,
  ) async {
    app.server.on(_ask, (_) async {
      await Future<void>.delayed(const Duration(seconds: 1));
      throw const FakeError(409, 'conflict', details: {'sosId': 'sos-kemal'});
    });
    await app.open(tester);
    await tester.settle();
    app.router.push(askPath('kemal')).ignore();
    await tester.pump(const Duration(milliseconds: 300));
    // It was held on the widget, and the app opens its page.
    app.phone.alert.setSos(
      const SosProgress(id: 'mine', kind: SosKind.sos, stage: SosStage.sending),
    );
    app.phone.core.emit(LinkOpened(Links.sos('mine')));
    await tester.settle();
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    expect(app.server.called(_ask), hasLength(1));
    expect(app.path, Links.sos('mine'));
  });

  testApp('a second tap shows the question that is open', (tester, app) async {
    app.server.checkins([
      checkinJson(first: ['mehmet']),
    ]);
    await app.open(tester);
    await tester.settle();
    app.router.push(askPath('kemal')).ignore();
    await tester.settle();
    expect(find.text('Kemal henüz yanıt vermedi'), findsWidgets);
    expect(find.text('Soruyu geri al'), findsOneWidget);
    expect(app.server.called(_ask), isEmpty);
  });

  testApp('without internet nothing is pretended, and a new try asks once', (
    tester,
    app,
  ) async {
    app.server.on(_ask, (_) => listToJson([toKemal]));
    await app.open(tester);
    await tester.settle();
    app.setOnline(false);
    app.router.push(askPath('kemal')).ignore();
    await tester.settle();
    expect(find.text('Soru gitmedi'), findsOneWidget);
    expect(find.text('Ara'), findsOneWidget);

    app.setOnline(true);
    app.server.on(_ask, (_) => throw const FakeError(500, 'internal'));
    await tester.tap(find.text('Tekrar dene'));
    await tester.settle();
    expect(find.text('Soru gitmedi'), findsOneWidget);
    app.server
      ..checkins([toKemal])
      ..on(_ask, (_) => listToJson([toKemal]));
    await tester.tap(find.text('Tekrar dene'));
    await tester.settle();
    expect(find.text('Kemal henüz yanıt vermedi'), findsWidgets);
    final ids = {
      for (final one in app.server.called(_ask)) (one.body! as Json)['id'],
    };
    expect(ids, hasLength(1));
  });

  testApp('nobody knows whether it went out: that is what it says', (
    tester,
    app,
  ) async {
    app.server.on(_ask, (_) async {
      await Future<void>.delayed(const Duration(seconds: 20));
      return listToJson([toKemal]);
    });
    await app.open(tester, path: askPath('kemal'));
    await tester.pump(const Duration(seconds: 9));
    await tester.settle();
    expect(find.text('Sorunun gidip gitmediği belli değil'), findsOneWidget);
    expect(find.text('Tekrar denersen iki kez sorulmaz'), findsOneWidget);
    await tester.pump(const Duration(seconds: 15));
  });

  testApp('too often: the sentence of the server, and calling', (
    tester,
    app,
  ) async {
    app.server.on(
      _ask,
      (_) => throw const FakeError(
        429,
        'rate_limited',
        message: 'Bu saat içinde üç kez sordun',
        details: {'retryAfterSec': 900},
      ),
    );
    await app.open(tester, path: askPath('kemal'));
    await tester.settle();
    expect(find.text('Bu saat içinde üç kez sordun'), findsOneWidget);
    expect(find.text('Tekrar dene'), findsNothing);
    expect(find.text('Ara'), findsOneWidget);
  });

  testApp('whoever needs help is not asked, their emergency opens', (
    tester,
    app,
  ) async {
    app.server.on(
      _ask,
      (_) => throw const FakeError(
        409,
        'conflict',
        message: 'Kemal yardım istiyor',
        details: {'sosId': 'sos-7'},
      ),
    );
    await app.open(tester);
    app.router.push(askPath('kemal')).ignore();
    await tester.settle();
    expect(app.path, Links.sos('sos-7'));
  });

  testApp('taking it back leaves its page', (tester, app) async {
    app.server
      ..checkins([
        checkinJson(first: ['mehmet']),
      ])
      ..on('POST $_of/cancel', (_) {
        app.server.checkins([]);
        return null;
      });
    await app.open(tester, path: Links.checkin('question'));
    await tester.settle();
    await tester.tap(find.text('Soruyu geri al'));
    await tester.settle();
    expect(app.server.called('POST $_of/cancel'), hasLength(1));
    expect(app.path, Links.home);
    expect(find.text('Soruyu geri aldın'), findsOneWidget);
  });

  testApp('once others know it, only talking to them ends it', (
    tester,
    app,
  ) async {
    Json told({String state = 'open', String? by}) => checkinJson(
      from: ['zeynep'],
      asked: const Duration(minutes: 12),
      shown: const Duration(minutes: 12),
      told: [
        toldJson('ayse', const Duration(minutes: 2), reached: Duration.zero),
      ],
      state: state,
      endedBy: by,
      ended: by == null ? null : Duration.zero,
      closedBy: by == null ? null : 'ayse',
    );
    app.server
      ..checkins([told()])
      ..on('POST $_of/settle', (_) {
        final settled = told(state: 'cancelled', by: 'settled');
        app.server.checkins([settled]);
        return settled;
      });
    await app.open(tester, path: Links.checkin('question'));
    await tester.settle();
    expect(find.text('Soruyu geri al'), findsNothing);

    app.setOnline(false);
    await tester.settle();
    await tester.tap(find.text('Konuştum, iyi'));
    await tester.settle();
    // It did not happen, and the page says so without covering the button.
    expect(find.text('Konuştum, iyi'), findsOneWidget);
    expect(
      tester
          .getBottomLeft(
            find.descendant(
              of: find.byType(SnackBar),
              matching: find.byType(Text),
            ),
          )
          .dy,
      lessThan(tester.getTopLeft(find.text('Ara')).dy),
    );

    app.setOnline(true);
    await tester.settle();
    await tester.tap(find.text('Konuştum, iyi'));
    await tester.settle();
    expect(find.text('Kemal ile konuştun'), findsWidgets);
    expect(find.text('“Konuştum, iyi” dedin'), findsOneWidget);
    expect(find.text('Tekrar sor'), findsOneWidget);
  });

  testApp('an SOS has taken over: its page is one tap away', (
    tester,
    app,
  ) async {
    app.server
      ..checkins([
        checkinJson(state: 'help', endedBy: 'sos', ended: Duration.zero),
      ])
      ..answer('GET /me/sos', listToJson([sosJson(id: 'sos-9', who: 'kemal')]));
    await app.open(tester, path: Links.checkin('question'));
    await tester.settle();
    expect(find.text('Kemal yardım istiyor'), findsWidgets);
    await tester.tap(find.text('SOS sayfasını aç'));
    await tester.settle();
    expect(app.path, Links.sos('sos-9'));
  });

  testApp('what I may not see is gone', (tester, app) async {
    await app.open(tester, path: Links.checkin('question'));
    await tester.settle();
    expect(find.text(app.l10n.coreGoneTitle), findsOneWidget);
  });

  group('everybody', () {
    List<Json> all({Map<String, Json> change = const {}}) => [
      for (final id in ['mehmet', 'zeynep', 'can', 'nermin', 'kemal'])
        change[id] ??
            checkinJson(
              id: 'to-$id',
              to: id,
              asked: Duration.zero,
              shown: Duration.zero,
              reachable: id != 'kemal',
            ),
    ];

    testApp('one tap, one row for each', (tester, app) async {
      app.server.on(_ask, (_) {
        app.server.checkins(all());
        return listToJson(all());
      });
      await app.open(tester);
      app.router.push(Links.askEverybody).ignore();
      await tester.settle();
      expect((app.server.called(_ask).single.body! as Json)['memberIds'], [
        'mehmet',
        'zeynep',
        'can',
        'nermin',
        'kemal',
      ]);
      expect(find.text('5 kişi henüz yanıt vermedi'), findsWidgets);
      expect(find.text('Şimdi soruldu'), findsNWidgets(4));
      expect(find.text('Telefonuna ulaşılamıyor'), findsOneWidget);

      Json ok(String id) => checkinJson(
        id: 'to-$id',
        to: id,
        asked: Duration.zero,
        state: 'ok',
        endedBy: 'answer',
        ended: Duration.zero,
        answer: id == 'can' ? 'Derste' : null,
      );
      app.server.checkins(
        all(change: {for (final id in everybody.skip(1).take(4)) id: ok(id)}),
      );
      app.server.emit('checkin.changed', {'id': 'to-can', 'memberId': 'can'});
      await tester.settle();
      // Whoever still has to answer stands first.
      expect(find.text('Kemal: telefonuna ulaşılamıyor'), findsWidgets);
      expect(
        tester.getTopLeft(find.text('Kemal').last).dy,
        lessThan(tester.getTopLeft(find.text('Can').last).dy),
      );
      expect(find.text('“Derste”'), findsOneWidget);

      app.server.checkins(
        all(change: {for (final id in everybody.skip(1)) id: ok(id)}),
      );
      app.server.emit('checkin.changed', {
        'id': 'to-kemal',
        'memberId': 'kemal',
      });
      await tester.settle();
      expect(find.text('Herkes iyi'), findsWidgets);
      await tester.tap(find.text('“Derste”'));
      await tester.settle();
      expect(app.path, Links.checkin('to-can'));
      expect(find.text('Can iyi'), findsWidgets);
    });

    testApp('nobody waits for an answer of somebody whose app is off', (
      tester,
      app,
    ) async {
      final asked = [
        for (final one in all())
          if (one['toId'] != 'mehmet') one,
      ];
      app.server
        ..answer(
          'GET $familyPath',
          familyJson(
            change: {
              'mehmet': {'presence': presenceJson('paused', off: true)},
            },
          ),
        )
        ..on(_ask, (_) {
          app.server.checkins(asked);
          return listToJson(asked);
        });
      await app.open(tester);
      app.router.push(Links.askEverybody).ignore();
      await tester.settle();
      expect(find.text('4 kişi henüz yanıt vermedi'), findsWidgets);
      expect(find.text('Fambrella telefonunda kapalı'), findsOneWidget);
      expect(find.bySemanticsLabel('Ara: Mehmet'), findsOneWidget);
    });

    testApp('pressed by mistake: gone before anybody else hears of it', (
      tester,
      app,
    ) async {
      app.server.checkins(all());
      final back = <String>[];
      for (final id in everybody.skip(1)) {
        app.server.on('POST $familyPath/checkins/to-$id/cancel', (_) {
          back.add(id);
          if (back.length == 5) app.server.checkins([]);
          return null;
        });
      }
      await app.open(tester, path: checkinsPath);
      await tester.settle();
      await tester.tap(find.text('Soruları geri al'));
      await tester.settle();
      expect(back, unorderedEquals(everybody.skip(1)));
      expect(app.path, Links.home);
    });

    testApp('nobody was asked lately', (tester, app) async {
      await app.open(tester, path: checkinsPath);
      await tester.settle();
      expect(find.text('Son günlerde kimseye sorulmadı'), findsOneWidget);
      expect(find.text('Herkese sor'), findsOneWidget);
    });
  });

  group('at home', () {
    testApp('my question is answered with one tap', (tester, app) async {
      app.server
        ..checkins([
          checkinJson(from: ['mehmet'], to: 'ayse', first: ['mehmet']),
        ])
        ..on('POST $_of/answer', (_) {
          final ok = checkinJson(
            from: ['mehmet'],
            to: 'ayse',
            state: 'ok',
            endedBy: 'answer',
            ended: Duration.zero,
          );
          app.server.checkins([ok]);
          return ok;
        });
      await app.open(tester);
      await tester.settle();
      expect(find.text('Nasılsın?'), findsOneWidget);
      await tester.tap(find.widgetWithText(FbButton, 'İyiyim'));
      await tester.settle();
      expect(app.server.called('POST $_of/answer'), hasLength(1));
      expect(find.text('Nasılsın?'), findsNothing);
      expect(find.text('Mehmet haber aldı'), findsOneWidget);
    });

    testApp('whoever has not answered stands there, and leads to the page', (
      tester,
      app,
    ) async {
      app.server.checkins([
        checkinJson(first: ['mehmet']),
      ]);
      await app.open(tester);
      await tester.settle();
      await tester.tap(find.text('Kemal henüz yanıt vermedi').first);
      await tester.settle();
      expect(app.path, Links.checkin('question'));
    });

    testApp('"Yardım lazım" of somebody comes before everything', (
      tester,
      app,
    ) async {
      app.server.checkins([
        checkinJson(id: 'other', to: 'can'),
        checkinJson(from: ['mehmet'], to: 'ayse', first: ['mehmet']),
        checkinJson(
          id: 'help',
          to: 'nermin',
          state: 'help',
          endedBy: 'answer',
          ended: const Duration(minutes: 4),
          told: [toldJson('ayse', const Duration(minutes: 4))],
        ),
      ]);
      await app.open(tester);
      await tester.settle();
      final help = tester.getTopLeft(find.text('Nermin yardım istiyor').first);
      final mine = tester.getTopLeft(find.text('Nasılsın?').first);
      expect(help.dy, lessThan(mine.dy));
    });

    /// The panel of this person with what my feature adds, and nothing else.
    void only(TestApp app) => app.replace.add(
      featureModulesProvider.overrideWithValue([
        for (final module in featureModules)
          if (const {
            'home',
            'today',
            'sos',
            'chat',
            'family',
          }.contains(module.name))
            module,
        checkinsModule,
      ]),
    );

    Future<void> openMe(WidgetTester tester, TestApp app) async {
      only(app);
      await app.open(tester, path: Links.member('ayse'), leadsTo: Links.home);
      await tester.settle();
    }

    testApp('"İyiyim" without being asked', (tester, app) async {
      app.server.answer('POST $familyPath/ok', null);
      await openMe(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.server.called('POST $familyPath/ok'), hasLength(1));
      expect(find.text('Ailene haber verildi'), findsOneWidget);
    });

    for (final (state, isOff) in [('paused', true), ('paused', false)]) {
      testApp('with Fambrella off for everybody else (licence: $isOff) nobody '
          'has heard it', (tester, app) async {
        app.server
          ..answer('POST $familyPath/ok', null)
          ..answer(
            'GET $familyPath',
            familyJson(
              change: {
                for (final id in everybody)
                  if (id != 'ayse')
                    id: {'presence': presenceJson(state, off: isOff)},
              },
            ),
          );
        await openMe(tester, app);
        await tester.tap(find.text('İyiyim'));
        await tester.settle();
        expect(app.server.called('POST $familyPath/ok'), hasLength(1));
        expect(find.text('Ailene haber verildi'), findsNothing);
        expect(find.text('Ailen sonra görecek'), findsOneWidget);
      });
    }

    testApp('nothing is said of it above a call for help', (tester, app) async {
      app.server.on('POST $familyPath/ok', (_) async {
        await Future<void>.delayed(const Duration(seconds: 1));
        return null;
      });
      await openMe(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.pump(const Duration(milliseconds: 200));
      // It was held on the widget, and the app opens its page.
      app.phone.alert.setSos(
        const SosProgress(
          id: 'mine',
          kind: SosKind.sos,
          stage: SosStage.sending,
        ),
      );
      app.phone.core.emit(LinkOpened(Links.sos('mine')));
      await tester.settle();
      await tester.pump(const Duration(seconds: 1));
      await tester.settle();
      expect(app.server.called('POST $familyPath/ok'), hasLength(1));
      expect(app.path, Links.sos('mine'));
      expect(find.text('Ailene haber verildi'), findsNothing);
    });

    testApp('and what it says when it has to wait', (tester, app) async {
      await openMe(tester, app);
      app.setOnline(false);
      await tester.settle();
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(
        find.text('İnternet gelince ailene haber verilecek'),
        findsOneWidget,
      );
    });

    testApp('during an SOS "İyiyim" leads to its page', (tester, app) async {
      app.server.answer('POST $familyPath/ok', null);
      await openMe(tester, app);
      app.phone.alert.setSos(
        const SosProgress(
          id: 'mine',
          kind: SosKind.sos,
          stage: SosStage.sending,
        ),
      );
      await tester.settle();
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.path, Links.sos('mine'));
      expect(app.server.called('POST $familyPath/ok'), isEmpty);
    });

    testApp('of a silent SOS nothing is seen there', (tester, app) async {
      app.server.answer('POST $familyPath/ok', null);
      await openMe(tester, app);
      app.phone.alert.setSos(
        const SosProgress(
          id: 'mine',
          kind: SosKind.silent,
          stage: SosStage.sending,
        ),
      );
      await tester.settle();
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.path, Links.home);
      expect(find.text('Ailene haber verildi'), findsOneWidget);
    });
  });

  testApp('in "Bugün" the question stands first', (tester, app) async {
    app.replace.add(
      featureModulesProvider.overrideWithValue([
        for (final module in featureModules)
          if (const {
            'home',
            'today',
            'sos',
            'chat',
            'family',
          }.contains(module.name))
            module,
        checkinsModule,
      ]),
    );
    app.server
      ..checkins([
        checkinJson(from: ['mehmet'], to: 'ayse', first: ['mehmet']),
      ])
      ..on('POST $_of/answer', (_) {
        app.server.checkins([]);
        return checkinJson(from: ['mehmet'], to: 'ayse', state: 'ok');
      });
    await app.open(tester, path: Links.today);
    await tester.settle();
    expect(find.text('Nasılsın?'), findsOneWidget);
    expect(find.text('Mehmet soruyor'), findsOneWidget);
    await tester.tap(find.text('İyiyim'));
    await tester.settle();
    expect(app.server.called('POST $_of/answer'), hasLength(1));
    expect(find.text('Nasılsın?'), findsNothing);
  });
}
