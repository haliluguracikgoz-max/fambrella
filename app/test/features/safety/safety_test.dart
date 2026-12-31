import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/features/safety/safety_module.dart';
import 'package:fambrella/features/safety/ui/first_people.dart';
import 'package:flutter/material.dart' show Text;

import '../../support/app.dart';
import '../../support/safety.dart';

const _kemal = '$familyPath/members/kemal/safety';
const _mine = '$familyPath/members/ayse/safety';

const _byDay = 'Gündüz 4 saat hareketsiz kalırsa';

/// Ayşe looks after her father Kemal, and after herself.
void main() {
  /// The server keeps what it gets.
  void keep(TestApp app, String path, Json settings) {
    var saved = settings;
    app.server
      ..on('GET $path', (_) => saved)
      ..on('PUT $path', (request) => saved = request.body! as Json);
  }

  Json sent(TestApp app, String path) =>
      app.server.called('PUT $path').last.body! as Json;

  Json closeTo(String id, List<String> close, {String me = 'ayse'}) =>
      familyJson(
        me: me,
        change: {
          id: {'closeContactIds': close},
        },
      );

  group('the title says who hears first', () {
    for (final (close, title) in [
      (['ayse'], 'Kemal için önce sen haber alırsın'),
      (['ayse', 'nermin'], 'Kemal için önce sen ve Nermin haber alırsınız'),
      (['nermin'], 'Kemal için önce Nermin haber alır'),
      (<String>[], 'Kemal için önce sen haber alırsın'),
    ]) {
      testApp('$close', (tester, app) async {
        app.server.answer('GET $familyPath', closeTo('kemal', close));
        keep(app, _kemal, safetyJson());
        await app.open(tester, path: '/member/kemal/safety');
        await tester.settle();
        expect(find.text(title), findsWidgets);
      });
    }
  });

  testApp('other hours are kept, and nothing else changes', (
    tester,
    app,
  ) async {
    keep(app, _kemal, safetyJson(battery: 20, night: true));
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text(_byDay));
    await tester.settle();
    expect(find.text('İlk soru en erken 13:00 gibi gelir'), findsOneWidget);
    expect(
      find.text(
        'Telefonunun kilidini açması ya da onunla yürümesi yeter. '
        'Başkası kullanırsa anlayamayız.',
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('6'));
    await tester.settle();
    expect(find.text('İlk soru en erken 15:00 gibi gelir'), findsOneWidget);
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(sent(app, _kemal), safetyJson(hours: 6, battery: 20, night: true));
    expect(find.text('Kaydet'), findsNothing);
    expect(find.text('Gündüz 6 saat hareketsiz kalırsa'), findsOneWidget);
  });

  testApp('saved while a call for help has opened: only the sheet goes', (
    tester,
    app,
  ) async {
    var saved = safetyJson();
    app.server
      ..on('GET $_kemal', (_) => saved)
      ..on('PUT $_kemal', (request) async {
        await Future<void>.delayed(const Duration(seconds: 1));
        return saved = request.body! as Json;
      });
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text(_byDay));
    await tester.settle();
    await tester.tap(find.text('6'));
    await tester.settle();
    await tester.tap(find.text('Kaydet'));
    await tester.pump(const Duration(milliseconds: 200));
    // It was held on the widget, and the app opens its page.
    app.phone.alert.setSos(
      const SosProgress(id: 'mine', kind: SosKind.sos, stage: SosStage.sending),
    );
    app.phone.core.emit(LinkOpened(Links.sos('mine')));
    await tester.settle();
    await tester.pump(const Duration(seconds: 1));
    await tester.settle();
    expect(app.server.called('PUT $_kemal'), hasLength(1));
    expect(app.path, Links.sos('mine'));

    app.router.pop();
    await tester.settle();
    expect(app.path, '/member/kemal/safety');
    expect(find.byType(FbSheet), findsNothing);
    expect(find.text('Gündüz 6 saat hareketsiz kalırsa'), findsOneWidget);
  });

  for (final look in [Look.tr, Look.trLarge, Look.ar]) {
    testApp('the plus never stands in a line of its own, $look', look: look, (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath/members/uroma/safety', safetyJson());
      const chosen = ['ayse', 'selin', 'burak', 'max', 'hasan', 'elif', 'can'];
      for (var n = 1; n <= chosen.length; n++) {
        app.server.answer(
          'GET $familyPath',
          familyJson(
            who: largeFamily,
            change: {
              'uroma': {'closeContactIds': chosen.take(n).toList()},
            },
          ),
        );
        if (n == 1) {
          await app.open(tester, path: '/member/uroma/safety');
        } else {
          app.server.emit('family.changed');
        }
        await tester.settle();
        final faces = find.descendant(
          of: find.byType(FirstFaces),
          matching: find.byType(MemberAvatar),
        );
        expect(faces, findsNWidgets(n));
        final plus = tester.getCenter(
          find.descendant(
            of: find.byType(FirstFaces),
            matching: find.byIcon(FbIcons.plus),
          ),
        );
        expect(tester.getCenter(faces.last).dy, plus.dy, reason: '$n people');
        if (n <= 5) {
          expect(tester.getCenter(faces.first).dy, plus.dy, reason: '$n fit');
        }
      }
    });
  }

  testApp('off for a week, and the page says until when', (tester, app) async {
    keep(app, _kemal, safetyJson());
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text(_byDay));
    await tester.settle();
    await tester.tap(find.text('Bir süre kapat'));
    await tester.settle();
    expect(find.text('6 Ocak Çarşamba yeniden başlar'), findsOneWidget);
    await tester.tap(find.text('1 hafta kapat'));
    await tester.settle();
    expect(sent(app, _kemal), safetyJson(until: '2027-01-06'));
    expect(find.text('6 Ocak Çarşamba gününe kadar kapalı'), findsOneWidget);
    // Nobody watches over the day now, so the switch is about all of it.
    expect(find.text('Telefonuna 45 dakika ulaşılamazsa'), findsOneWidget);

    await tester.tap(find.text(_byDay));
    await tester.settle();
    await tester.tap(find.text('Aç'));
    await tester.settle();
    expect(sent(app, _kemal), safetyJson());
  });

  testApp('off for good', (tester, app) async {
    keep(app, _kemal, safetyJson());
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text(_byDay));
    await tester.settle();
    await tester.tap(find.text('Bir süre kapat'));
    await tester.settle();
    await tester.tap(find.text('Ben açana kadar'));
    await tester.settle();
    await tester.tap(find.text('Kapat'));
    await tester.settle();
    expect(sent(app, _kemal), safetyJson(watches: false));
    expect(find.text('Kapalı'), findsOneWidget);
  });

  testApp('hours that do not fit into the day cannot be kept', (
    tester,
    app,
  ) async {
    keep(app, _kemal, safetyJson(hours: 3, to: '12:00'));
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text('Gündüz 3 saat hareketsiz kalırsa'));
    await tester.settle();
    await tester.tap(find.text('4'));
    await tester.settle();
    expect(find.text('Seçtiğin saatler 4 saatten kısa'), findsOneWidget);
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(app.server.called('PUT $_kemal'), isEmpty);
  });

  testApp('refused, the sheet says why and nothing looks changed', (
    tester,
    app,
  ) async {
    app.server
      ..answer('GET $_kemal', safetyJson())
      ..on(
        'PUT $_kemal',
        (_) => throw const FakeError(
          400,
          'invalid_request',
          message: 'Bu saatler çok kısa.',
        ),
      );
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    await tester.tap(find.text('Pili %15 kalınca'));
    await tester.settle();
    await tester.tap(find.text('%30'));
    await tester.settle();
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(find.text('Bu saatler çok kısa.'), findsOneWidget);
    expect(find.text('Kaydet'), findsOneWidget);
    expect(find.text('Pili %15 kalınca'), findsOneWidget);
  });

  testApp('without internet the switch goes back and says so', (
    tester,
    app,
  ) async {
    keep(app, _kemal, safetyJson());
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Gece telefonuna ulaşılamazsa'));
    await tester.settle();
    expect(
      app.read(safetyProvider('kemal')).value!.value.tellsUnreachable,
      isFalse,
    );
    expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);

    app.setOnline(true);
    await tester.pump(const Duration(seconds: 5));
    await tester.tap(find.text('Gece telefonuna ulaşılamazsa'));
    await tester.settle();
    expect(sent(app, _kemal), safetyJson(night: true));
  });

  testApp('changed on another phone it changes here', (tester, app) async {
    app.server.answer('GET $_kemal', safetyJson());
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    app.server
      ..answer('GET $_kemal', safetyJson(hours: 8))
      ..emit('safety.changed', {'id': 'kemal', 'memberId': 'kemal'});
    await tester.settle();
    expect(find.text('Gündüz 8 saat hareketsiz kalırsa'), findsOneWidget);
  });

  group('nobody else gets there', () {
    for (final (me, who) in [
      ('ayse', 'mehmet'), // An adult decides alone.
      ('zeynep', 'kemal'),
      ('nermin', 'kemal'),
    ]) {
      testApp('$me to $who', me: me, (tester, app) async {
        await app.open(tester, path: '/member/$who/safety');
        await tester.settle();
        expect(find.byType(FbGone), findsOneWidget);
        // One title on every page: the words that it is gone.
        expect(find.text('Güvenlik'), findsNothing);
        expect(
          app.server.called('GET $familyPath/members/$who/safety'),
          isEmpty,
        );
      });
    }

    test('and there is no row for them', () {
      final row = safetyModule.personSettings.single;
      bool shows(String me, String who) {
        final family = FamilyState.fromJson(familyJson(me: me));
        return row.isVisible(family, family.member(who)!);
      }

      expect(shows('ayse', 'kemal'), isTrue);
      expect(shows('mehmet', 'can'), isTrue);
      expect(shows('ayse', 'mehmet'), isFalse);
      expect(shows('zeynep', 'kemal'), isFalse);
      expect(shows('ayse', 'ayse'), isFalse);
    });
  });

  // Emergency contacts get an SMS only when no phone rings or nobody reacts for three
  // minutes. Nobody may count on more.
  group('who comes when I start an SOS', () {
    for (final (look, count, who, words) in [
      (Look.tr, 0, everybody, 'Bütün aile haber alır'),
      (
        Look.tr,
        2,
        everybody,
        'Bütün aile haber alır, yanıt gelmezse 2 acil durum kişin de',
      ),
      (
        Look.en,
        1,
        everybody,
        'Your whole family is told, and 1 emergency contact if nobody answers',
      ),
      (
        Look.en,
        3,
        everybody,
        'Your whole family is told, and 3 emergency contacts if nobody answers',
      ),
      // Alone in the family they get it at once.
      (Look.tr, 2, ['ayse'], '2 acil durum kişin haber alır'),
    ]) {
      testApp(
        '${look.language.code}, $count contacts, ${who.length} in the '
        'family',
        look: look,
        (tester, app) async {
          app.server
            ..answer('GET $familyPath', familyJson(who: who))
            ..answer(
              'GET $familyPath/members/ayse/emergency-contacts',
              contactsJson(count),
            );
          keep(app, _mine, safetyJson(watches: false));
          await app.open(tester, path: '/safety');
          await tester.settle();
          expect(find.text(words), findsOneWidget);
        },
      );
    }
  });

  group('about myself', () {
    testApp('every row says what happens', (tester, app) async {
      keep(app, _mine, safetyJson(watches: false));
      await app.open(tester, path: '/safety');
      await tester.settle();
      expect(find.text('Senin için önce Mehmet haber alır'), findsWidgets);
      expect(find.text('30 saniye yanıt vermezsen SOS başlar'), findsOneWidget);
      expect(find.text('Gündüz hareketsiz kalırsan'), findsOneWidget);
      expect(find.text('Kapalı'), findsOneWidget);
      expect(find.text('Ailedeki herkes çalabilir'), findsOneWidget);
      expect(find.text('Kime gideceğini seç'), findsOneWidget);
      expect(
        find.text('Telefonun kapanınca da yakınların haber alır'),
        findsOneWidget,
      );
    });

    testApp('the hours say what is enough, in words to me', (
      tester,
      app,
    ) async {
      keep(app, _mine, safetyJson(hours: 8, to: '15:00'));
      await app.open(tester, path: '/safety');
      await tester.settle();
      await tester.tap(find.text('Gündüz 8 saat hareketsiz kalırsan'));
      await tester.settle();
      // Also below the warning that the hours do not fit into the day.
      expect(find.text('Seçtiğin saatler 8 saatten kısa'), findsOneWidget);
      expect(
        find.text(
          'Telefonunun kilidini açman ya da onunla yürümen yeter. '
          'Başkası kullanırsa anlayamayız.',
        ),
        findsOneWidget,
      );
    });

    for (final (who, then) in [
      (everybody, 'Telefonun kapanınca da bütün aile haber alır'),
      (['ayse', 'mehmet'], 'Şu an haber alacak kimse yok'),
    ]) {
      testApp('with Fambrella off for Mehmet: $then', (tester, app) async {
        keep(app, _mine, safetyJson());
        app.server.answer(
          'GET $familyPath',
          familyJson(
            who: who,
            change: {
              'ayse': {
                'closeContactIds': ['mehmet'],
              },
              'mehmet': {'presence': presenceJson('paused', off: true)},
            },
          ),
        );
        await app.open(tester, path: '/safety');
        await tester.settle();
        expect(find.text(then), findsOneWidget);
      });
    }

    testApp('the phone need not ask after a crash', (tester, app) async {
      keep(app, _mine, safetyJson());
      await app.open(tester, path: '/safety');
      await tester.settle();
      await tester.tap(find.text('Kaza yaparsan'));
      await tester.settle();
      await tester.tap(find.text('Hafif çarpmada da'));
      await tester.settle();
      expect(sent(app, _mine), safetyJson(sensitivity: 'high'));
      await tester.tap(find.text('Telefonun sorsun'));
      await tester.settle();
      expect(sent(app, _mine), safetyJson(sensitivity: 'high', crash: false));
      // Without it there is nothing to choose.
      expect(find.text('Hafif çarpmada da'), findsNothing);
      // It can be tried all the same.
      expect(find.text('Dene'), findsOneWidget);
    });

    testApp('the crash alert can be tried, one sheet after the other', (
      tester,
      app,
    ) async {
      keep(app, _mine, safetyJson());
      await app.open(tester, path: '/safety');
      await tester.settle();
      await tester.tap(find.text('Kaza yaparsan'));
      await tester.settle();
      await tester.tap(find.text('Dene'));
      await tester.settle();
      expect(find.byType(FbSheet), findsOneWidget);
      expect(find.text('Kaza uyarısını dene'), findsOneWidget);
      expect(app.phone.alert.calls, isEmpty);
      await tester.tap(find.text('Dene'));
      await tester.settle();
      expect(app.phone.alert.calls, ['startCrashCountdown drill']);
      expect(find.byType(FbSheet), findsNothing);
      expect(app.path, '/safety');
    });

    testApp('who may sound a siren applies at once', (tester, app) async {
      keep(app, _mine, safetyJson());
      await app.open(tester, path: '/safety');
      await tester.settle();
      await tester.tap(find.text('Telefonunda siren'));
      await tester.settle();
      await tester.tap(find.text(app.l10n.onboardingSirenNobody));
      await tester.settle();
      expect(sent(app, _mine), safetyJson(siren: 'nobody'));
      expect(find.text('Kimse çalamaz'), findsOneWidget);
      expect(find.text('Telefonunda kim siren çalabilsin?'), findsNothing);
    });

    testApp('the siren can be heard once', (tester, app) async {
      keep(app, _mine, safetyJson());
      await app.open(tester, path: '/safety');
      await tester.settle();
      await tester.tap(find.text('Telefonunda siren'));
      await tester.settle();
      await tester.tap(find.text('Sireni dene'));
      await tester.settle();
      expect(app.phone.alert.calls, contains('testSiren'));
    });

    testApp('alone it says what is missing, and claims nothing', (
      tester,
      app,
    ) async {
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
      keep(app, _mine, safetyJson());
      await app.open(tester, path: '/safety');
      await tester.settle();
      expect(find.text('Davet et'), findsOneWidget);
      expect(find.text('Kaza yaparsan'), findsOneWidget);
      for (final gone in [
        'Pilin %15 kalınca',
        'Sessiz SOS',
        'Güvenlik sayacı',
      ]) {
        expect(find.text(gone), findsNothing, reason: gone);
      }
      final words = tester
          .widgetList<Text>(find.byType(Text))
          .map((text) => text.data ?? '');
      expect(words.where((text) => text.contains('Bütün aile')), isEmpty);
    });
  });

  testApp('while the protection is off nobody believes that this works', (
    tester,
    app,
  ) async {
    keep(app, _mine, safetyJson());
    await app.phone.core.pause();
    await app.open(tester, path: '/safety');
    await tester.settle();
    await tester.tap(find.textContaining('Koruma kapalı.'));
    await tester.settle();
    expect(app.path, Links.protection);
  });

  testApp('nor for somebody who has switched it off', (tester, app) async {
    keep(app, _kemal, safetyJson());
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'kemal': {
            'presence': {'state': 'paused'},
          },
        },
      ),
    );
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    expect(find.text('Kemal için haberler durdu'), findsWidgets);
    expect(find.textContaining('Koruması kapalı.'), findsWidgets);
  });

  testApp('nor for somebody whose app is off', (tester, app) async {
    keep(app, _kemal, safetyJson());
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'kemal': {
            'presence': {'state': 'paused', 'off': true},
          },
        },
      ),
    );
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    expect(find.text('Kemal için haberler durdu'), findsWidgets);
    expect(find.textContaining('Fambrella telefonunda kapalı.'), findsWidgets);
    expect(find.textContaining('Koruması kapalı.'), findsNothing);
    expect(find.widgetWithText(FbButton, 'Ara'), findsOneWidget);
    // Not a word on who hears of what, but it can be made ready for afterwards.
    expect(find.textContaining('önce'), findsNothing);
    expect(find.textContaining('Önce'), findsNothing);
    await tester.tap(find.text('Gündüz 4 saat hareketsiz kalırsa'));
    await tester.settle();
    expect(find.byType(FbSheet), findsOneWidget);
  });

  testApp('whoever hears nothing is not named as the first to hear', (
    tester,
    app,
  ) async {
    keep(app, _kemal, safetyJson());
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'kemal': {
            'closeContactIds': ['mehmet', 'nermin'],
          },
          'mehmet': {
            'presence': {'state': 'paused', 'off': true},
          },
        },
      ),
    );
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    expect(find.text('Kemal için önce Nermin haber alır'), findsWidgets);
    await tester.tap(
      find.text('Mehmet: Fambrella telefonunda kapalı. Başka birini seç.'),
    );
    await tester.settle();
    expect(find.byType(FbSheet), findsOneWidget);
  });

  testApp('when none of them hears it, the whole family does', (
    tester,
    app,
  ) async {
    keep(app, _kemal, safetyJson());
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'kemal': {
            'closeContactIds': ['mehmet'],
          },
          'mehmet': {
            'presence': {'state': 'paused', 'off': true},
          },
        },
      ),
    );
    await app.open(tester, path: '/member/kemal/safety');
    await tester.settle();
    expect(find.text('Kemal için bütün aile haber alır'), findsWidgets);
    expect(
      find.text(
        'Önce ona sorulur. 10 dakika yanıt yoksa bütün aile haber alır.',
      ),
      findsOneWidget,
    );
  });

  testApp('nor does it name somebody when there is nobody else', (
    tester,
    app,
  ) async {
    keep(app, _mine, safetyJson());
    app.server.answer(
      'GET $familyPath',
      familyJson(
        who: ['ayse', 'mehmet'],
        change: {
          'mehmet': {
            'presence': {'state': 'paused', 'off': true},
          },
        },
      ),
    );
    await app.open(tester, path: '/safety');
    await tester.settle();
    expect(find.text('Senin için haberler durdu'), findsWidgets);
    expect(find.text('Mehmet: Fambrella telefonunda kapalı.'), findsOneWidget);
  });

  testApp('the menu leads there', (tester, app) async {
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
        safetyModule,
      ]),
    );
    keep(app, _mine, safetyJson());
    await app.open(tester, path: Links.menu);
    await tester.settle();
    await tester.tap(find.text('Güvenlik'));
    await tester.settle();
    expect(app.path, '/safety');
  });
}
