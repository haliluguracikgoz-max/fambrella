import 'dart:ui' show Tristate;

import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/app/link_opener.dart';
import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_switch.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../../support/app.dart';
import '../meds/meds_samples.dart' show MedsServer, medJson;
import 'simple_samples.dart';

void main() {
  Future<void> open(WidgetTester tester, TestApp app) async {
    await app.open(tester, path: Links.simple);
    await tester.settle();
  }

  /// The tile, wherever its word stands.
  Finder tile(String word) => find.bySemanticsLabel(RegExp('^$word'));

  group('İyiyim', () {
    testApp('one tap, and the tile says that the family knows', me: 'nermin', (
      tester,
      app,
    ) async {
      final phone = bigButtons(app);
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.server.called(sayOk), hasLength(1));
      expect(find.text('Ailene haber verildi'), findsOneWidget);
      expect(phone.sounds, [BigSound.done]);

      await tester.pump(const Duration(seconds: 3));
      expect(find.text('İyiyim'), findsOneWidget);
      expect(find.text('Ailene haber verildi'), findsNothing);
    });

    testApp('a second tap out of worry is told only once', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      await tester.pump(const Duration(seconds: 4));
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Ailene haber verildi'), findsOneWidget);
      expect(app.server.called(sayOk), hasLength(1));
    });

    testApp('without internet it waits, and nothing else is claimed', (
      tester,
      app,
    ) async {
      final phone = bigButtons(app);
      await open(tester, app);
      app.setOnline(false);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      const waiting = 'İnternet gelince haber verilecek';
      expect(find.text(waiting), findsOneWidget);
      expect(phone.sounds, [BigSound.noted]);
      // As long as it lasts.
      await tester.pump(const Duration(minutes: 20));
      expect(find.text(waiting), findsOneWidget);

      app.setOnline(true);
      await tester.settle();
      expect(find.text(waiting), findsNothing);
      expect(find.text('Ailene haber verildi'), findsOneWidget);
      expect(phone.sounds.last, BigSound.done);
    }, me: 'nermin');

    testApp('nobody hears a day later that all was well', me: 'nermin', (
      tester,
      app,
    ) async {
      final phone = bigButtons(app);
      await open(tester, app);
      app.setOnline(false);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      await tester.pump(const Duration(hours: 24, minutes: 5));
      await tester.settle();
      app.setOnline(true);
      await tester.settle();
      expect(find.text('İnternet gelince haber verilecek'), findsNothing);
      expect(find.text('Ailene haber verildi'), findsNothing);
      expect(phone.sounds, [BigSound.noted]);
      expect(app.server.called(sayOk), isEmpty);
    });

    testApp('refused, it says so and can be tried again', me: 'nermin', (
      tester,
      app,
    ) async {
      final phone = bigButtons(app);
      app.server.on(
        sayOk,
        (_) => throw const FakeError(400, 'invalid_request'),
      );
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Haber verilemedi, tekrar dene'), findsOneWidget);
      expect(phone.sounds, isEmpty);

      // At once, still without success, and again after a while.
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.server.called(sayOk), hasLength(2));
      expect(find.text('Ailene haber verildi'), findsNothing);
      await tester.pump(const Duration(minutes: 2));
      expect(find.text('Haber verilemedi, tekrar dene'), findsOneWidget);
      app.server.answer(sayOk, null);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Ailene haber verildi'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
      expect(find.text('Haber verilemedi, tekrar dene'), findsNothing);
    });

    testApp('nor while it is stopped on all phones', (tester, app) async {
      bigButtons(
        app,
        change: {
          for (final id in everybody)
            if (id != 'nermin') id: {'presence': presenceJson('paused')},
        },
      );
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Ailene haber verildi'), findsNothing);
      expect(find.text('Ailen sonra görecek'), findsOneWidget);
    });

    testApp('while everybody has the app off nobody is told now', (
      tester,
      app,
    ) async {
      final phone = bigButtons(app, change: allOff);
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.server.called(sayOk), hasLength(1), reason: 'for later');
      expect(find.text('Ailene haber verildi'), findsNothing);
      expect(find.text('Ailen sonra görecek'), findsOneWidget);
      expect(find.byIcon(FbIcons.clock), findsOneWidget);
      expect(phone.sounds, [BigSound.noted]);
      await tester.pump(const Duration(seconds: 3));
      expect(find.text('İyiyim'), findsOneWidget);
      expect(find.byIcon(FbIcons.clock), findsNothing);
    }, me: 'nermin');

    testApp('alone in the family nobody is told', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app, who: ['nermin']);
      await open(tester, app);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(find.text('Ailende henüz kimse yok'), findsOneWidget);
      expect(app.server.called(sayOk), isEmpty);
    });
  });

  group('Ara', () {
    testApp('close contacts first, and the whole tile calls', me: 'nermin', (
      tester,
      app,
    ) async {
      final phone = bigButtons(
        app,
        change: {
          'nermin': {
            'closeContactIds': ['zeynep'],
          },
          'can': {'phone': null},
        },
      );
      await open(tester, app);
      await tester.tap(find.text('Ara'));
      await tester.settle();
      expect(find.text('Kimi arayalım?'), findsOneWidget);
      double top(String name) => tester.getTopLeft(find.text(name)).dy;
      expect(top('Zeynep'), lessThan(top('Ayşe')));
      expect(top('Ayşe'), lessThan(top('Mehmet')));
      expect(find.text('Can'), findsNothing, reason: 'has no number');
      expect(find.text('Nermin'), findsNothing);
      expect(find.text('Okulda'), findsOneWidget);
      expect(find.text('Ofis'), findsOneWidget, reason: 'has its own name');

      await tester.tapAt(
        tester.getRect(tile('Zeynep')).centerRight - const Offset(8, 0),
      );
      await tester.pump();
      expect(phone.dialled, ['+90 555 000 00 03']);

      await tester.tap(find.text('Geri'));
      await tester.settle();
      expect(app.path, Links.simple);
    });

    testApp(
      'in the largest text no name is broken, and the tile still says "Ara"',
      me: 'nermin',
      look: Look.trHuge,
      (tester, app) async {
        bigButtons(
          app,
          change: {
            'mehmet': {'displayName': 'Abdurrahmangazi'},
          },
        );
        await app.open(tester, path: SimpleLinks.call);
        await tester.settle();
        for (final name in ['Zeynep', 'Abdurrahmangazi']) {
          await tester.scrollUntilVisible(
            find.text(name),
            80,
            scrollable: find.byType(Scrollable).first,
          );
          final words = tester.renderObject<RenderParagraph>(
            find.descendant(
              of: find.text(name),
              matching: find.byType(RichText),
            ),
          );
          expect(
            words.getBoxesForSelection(
              TextSelection(baseOffset: 0, extentOffset: name.length),
            ),
            hasLength(1),
            reason: '$name stands on one line',
          );
          final read = tester.getSemantics(tile(name)).label;
          expect(read.split('\n').last, 'Ara', reason: read);
        }
      },
    );

    testApp('a phone that is off says so before the call', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(
        app,
        change: {
          'ayse': {'presence': presenceJson('off')},
        },
      );
      await open(tester, app);
      await tester.tap(find.text('Ara'));
      await tester.settle();
      expect(find.text('Telefon kapalı'), findsOneWidget);
    });

    testApp('a tablet says that it cannot call', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app, cannotCall: true);
      await open(tester, app);
      await tester.tap(find.text('Ara'));
      await tester.settle();
      await tester.tap(find.text('Ayşe'));
      await tester.settle();
      expect(find.text('Bu telefonla arama yapılamıyor'), findsOneWidget);
    });
  });

  group('Yardım iste', () {
    testApp('held for two seconds it calls for help', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      final finger = await tester.startGesture(
        tester.getCenter(find.text('Yardım iste')),
      );
      await tester.pump();
      expect(find.text('Bırakma, basılı tut'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 2100));
      await finger.up();
      await tester.settle();
      expect(app.phone.alert.calls, contains('startSos sos'));
      expect(app.path, Links.sos('sos-1'));
    });

    testApp('a tap asks first, and no is as easy as yes', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await tester.tap(find.text('Yardım iste'));
      await tester.settle();
      expect(find.text('Yardım istiyor musun?'), findsOneWidget);
      // Nobody may think that an ambulance is on its way.
      expect(find.textContaining('112'), findsOneWidget);
      expect(find.textContaining('aranmaz'), findsOneWidget);
      await tester.tap(find.text('Vazgeç'));
      await tester.settle();
      expect(app.phone.alert.calls, isEmpty);
      expect(app.path, Links.simple);

      await tester.tap(find.text('Yardım iste'));
      await tester.settle();
      await tester.tap(find.text('Yardım iste'));
      await tester.settle();
      expect(app.phone.alert.calls, contains('startSos sos'));
    });

    testApp('while it runs the tile leads back to it', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await app.phone.alert.startSos(kind: SosKind.sos);
      await tester.settle();
      await tester.tap(find.text('Yardım isteniyor'));
      await tester.settle();
      expect(app.path, Links.sos('sos-1'));
      expect(app.phone.alert.calls, ['startSos sos']);
    });

    testApp('a silent one is mentioned nowhere', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await app.phone.alert.startSos(kind: SosKind.silent);
      await tester.settle();
      expect(find.text('Yardım isteniyor'), findsNothing);
      expect(find.text('Yardım iste'), findsOneWidget);
    });
  });

  group('Nasılsın?', () {
    testApp('comes to the front by itself, whatever is open', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await tester.tap(find.text('Ara'));
      await tester.settle();

      app.server.checkins([checkinJson(to: 'nermin')]);
      app.server.emit('checkin.changed', {
        'id': 'question',
        'memberId': 'nermin',
      });
      await tester.settle();
      expect(app.path, Links.checkin('question'));

      // Back without an answer: the first tile says who waits for it.
      app.router.pop();
      await tester.settle();
      await tester.tap(find.text('Geri'));
      await tester.settle();
      expect(find.text('Ayşe soruyor'), findsOneWidget);
      await tester.tap(find.text('İyiyim'));
      await tester.settle();
      expect(app.server.called(sayOk), hasLength(1));
    });

    testApp('comes again when nobody has answered the first time', (
      tester,
      app,
    ) async {
      bigButtons(app);
      app.server.checkins([checkinJson(to: 'nermin', step: 1)]);
      await open(tester, app);
      expect(app.path, Links.checkin('question'));
      app.router.pop();
      await tester.settle();
      expect(app.path, Links.simple);

      app.server
        ..checkins([checkinJson(to: 'nermin', step: 2)])
        ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
      await tester.settle();
      expect(app.path, Links.checkin('question'));
    }, me: 'nermin');
  });

  group('inside', () {
    testApp('leaving asks first, and staying is easier', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
      expect(find.text('Büyük butonlardan çıkılsın mı?'), findsOneWidget);
      await tester.tap(find.text('Hayır, kalsın'));
      await tester.settle();
      expect(app.path, Links.simple);
      expect(app.server.called(changeNermin), isEmpty);

      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
      await tester.tap(find.text('Evet, çık'));
      await tester.settle();
      expect(app.server.called(changeNermin).single.body, {
        'simpleMode': false,
      });
      expect(app.path, Links.home);
    });

    testApp('without internet nobody leaves, and the page says why', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      app.setOnline(false);
      await tester.tap(find.byIcon(FbIcons.gearSix));
      await tester.settle();
      await tester.tap(find.text('Evet, çık'));
      await tester.settle();
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      await tester.tap(find.text('Hayır, kalsın'));
      await tester.settle();
      expect(app.path, Links.simple);
    }, me: 'nermin');

    testApp('what a notification opens has a big page', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      app.read(linkOpenerProvider).open('fambrella://member/zeynep');
      await tester.settle();
      expect(app.path, '/simple/call');
      for (final other in ['sharing', 'lists/1']) {
        app.read(linkOpenerProvider).open('fambrella://$other');
        await tester.settle();
        expect(app.path, Links.simple, reason: other);
      }
    });

    testApp('a screen reader finds every tile as one button', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await open(tester, app);
      for (final word in ['İyiyim', 'Ara', 'Yardım iste']) {
        final node = tester.getSemantics(tile(word));
        expect(node.flagsCollection.isButton, isTrue, reason: word);
        expect(
          node.getSemanticsData().hasAction(SemanticsAction.tap),
          isTrue,
          reason: word,
        );
      }
      // It cannot hold, so it is asked.
      tester.semantics.tap(find.semantics.byLabel('Yardım iste'));
      await tester.settle();
      expect(find.text('Yardım istiyor musun?'), findsOneWidget);
    });

    testApp(
      'five tiles fit on a small phone',
      me: 'nermin',
      look: Look.de.copyWith(size: const Size(360, 640)),
      (tester, app) async {
        bigButtons(app);
        MedsServer(app, [
          medJson('drops', of: 'nermin', name: 'Göz damlası', times: ['21:00']),
        ]);
        await open(tester, app);
        for (final words in [
          app.l10n.simpleOk,
          app.l10n.simpleCall,
          app.l10n.chatTitle,
          app.l10n.simpleMeds,
          app.l10n.simpleHelp,
        ]) {
          expect(find.text(words).hitTestable(), findsOneWidget);
        }
        expect(find.text(app.l10n.simpleMore).hitTestable(), findsNothing);
      },
    );

    testApp(
      'a screen reader goes on to what is below the edge',
      me: 'nermin',
      look: Look.trHuge.copyWith(size: const Size(360, 640)),
      (tester, app) async {
        bigButtons(app);
        await open(tester, app);
        final chat = find.semantics.byLabel('Mesajlar');
        expect(find.text('Mesajlar').hitTestable(), findsNothing);
        expect(chat, findsOne);
        tester.semantics.showOnScreen(chat);
        await tester.settle();
        final help = tester.getRect(tile('Yardım iste'));
        expect(find.text('Mesajlar').hitTestable(), findsOneWidget);
        expect(
          tester.getRect(find.text('Mesajlar')).bottom,
          lessThan(help.top - FbSize.button),
        );
        tester.semantics.tap(chat);
        await tester.settle();
        expect(app.path, startsWith('/simple/chat'));
      },
    );

    testApp(
      'a dose that waits below the edge lights the way to it',
      me: 'nermin',
      look: Look.trHuge,
      (tester, app) async {
        bigButtons(app);
        MedsServer(app, [
          medJson('drops', of: 'nermin', name: 'Göz damlası', times: ['09:30']),
        ]);
        await open(tester, app);
        Color? way(String words) => tester
            .widget<FbTap>(
              find.ancestor(of: find.text(words), matching: find.byType(FbTap)),
            )
            .color;
        final sun = tester.element(find.text('İyiyim')).colors.sun;
        expect(find.text('09:30').hitTestable(), findsNothing);
        expect(way('Devamı'), sun);
        await tester.tap(find.text('Devamı'));
        await tester.settle();
        expect(find.text('09:30').hitTestable(), findsOneWidget);
        expect(way('Başa dön'), isNot(sun));
        await tester.tap(find.text('Başa dön'));
        await tester.settle();
        expect(find.text('İyiyim').hitTestable(), findsOneWidget);
      },
    );

    for (final size in const [Size(360, 640), Size(360, 800)]) {
      testApp(
        'in the largest text on $size every tile can be reached, and the red '
        'one never goes away',
        me: 'nermin',
        look: Look.trHuge.copyWith(size: size),
        (tester, app) async {
          bigButtons(app);
          await open(tester, app);
          final help = tile('Yardım iste');
          final before = tester.getRect(help);
          expect(before.bottom, lessThanOrEqualTo(size.height - 36));
          await tester.scrollUntilVisible(
            find.text('Ara'),
            80,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.settle();
          expect(tester.getRect(help), before);
          // What leads on has a place of its own and covers no word.
          final way = find
              .byWidgetPredicate(
                (widget) =>
                    widget is Icon &&
                    const [
                      FbIcons.arrowDown,
                      FbIcons.arrowUp,
                    ].contains(widget.icon),
              )
              .hitTestable();
          for (final one in way.evaluate()) {
            final place = tester.getRect(find.byWidget(one.widget));
            expect(place.bottom, lessThan(before.top));
          }
          await tester.tap(find.text('Ara'));
          await tester.settle();
          expect(app.path, '/simple/call');
          await tester.scrollUntilVisible(
            find.text('Kemal'),
            80,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.tap(find.text('Geri'));
          await tester.settle();
          expect(app.path, Links.simple);
        },
      );
    }
  });

  group('switched on', () {
    testApp('by somebody else, they introduce themselves once', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app, isNew: true);
      await app.settings.set('user.simple', null);
      useBigButtons(app, isOn: false);
      await app.open(tester);
      await tester.settle();

      // Ayşe has done it on her phone.
      useBigButtons(app, isOn: true);
      app.server.emit('member.changed', {'memberId': 'nermin'});
      await tester.settle();
      expect(app.path, Links.simple);
      expect(find.text('Her şey artık daha büyük'), findsOneWidget);
      await tester.tap(find.text('Başlayalım'));
      await tester.settle();
      expect(find.text('İyiyim'), findsOneWidget);

      app.router.go(Links.simple);
      await tester.settle();
      expect(find.text('Her şey artık daha büyük'), findsNothing);
    });

    testApp('unwanted, one tap brings everything back', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app, isNew: true);
      await open(tester, app);
      await tester.tap(find.text('Eski görünüme dön'));
      await tester.settle();
      expect(app.path, Links.home);
    });
  });

  group('suggested to an elder', () {
    const question = 'Büyük butonlar ister misin?';

    void hasJustJoined(TestApp app, {String role = 'elder'}) {
      bigButtons(
        app,
        isNew: true,
        change: {
          'nermin': {'role': role},
        },
      );
      app.settings
        ..set('user.simple', null)
        ..set('user.simple.suggested', null);
      useBigButtons(
        app,
        isOn: false,
        change: {
          'nermin': {'role': role},
        },
      );
    }

    testApp('once, when the canopy has opened', me: 'nermin', (
      tester,
      app,
    ) async {
      hasJustJoined(app);
      await app.open(tester);
      await tester.settle();
      expect(find.text(question), findsNothing);
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      expect(find.text(question), findsOneWidget);
      await tester.tap(find.text('Şimdi değil'));
      await tester.settle();
      expect(app.path, Links.home);
      expect(app.server.called(changeNermin), isEmpty);

      await tester.pump(const Duration(minutes: 5));
      await tester.settle();
      expect(find.text(question), findsNothing);
      expect(app.settings['user.simple.suggested'], 'done');
    });

    testApp('going back is an answer too', me: 'nermin', (tester, app) async {
      hasJustJoined(app);
      await app.open(tester);
      await tester.settle();
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      expect(find.text(question), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.settle();
      expect(find.text(question), findsNothing);
      expect(app.settings['user.simple.suggested'], 'done');
    });

    testApp('yes opens the big buttons without another word', me: 'nermin', (
      tester,
      app,
    ) async {
      hasJustJoined(app);
      app.server.on(changeNermin, (_) {
        useBigButtons(app, isOn: true);
        return memberJson('nermin');
      });
      await app.open(tester);
      await tester.settle();
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      await tester.tap(find.text('Evet, isterim'));
      await tester.settle();
      expect(app.server.called(changeNermin).single.body, {'simpleMode': true});
      expect(app.path, Links.simple);
      expect(find.text('İyiyim'), findsOneWidget);
    });

    testApp('waits while somebody asks "Nasılsın?"', me: 'nermin', (
      tester,
      app,
    ) async {
      hasJustJoined(app);
      app.server.checkins([checkinJson(to: 'nermin')]);
      await app.open(tester);
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      expect(find.text(question), findsNothing);

      app.server
        ..checkins(const [])
        ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
      await tester.settle();
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      expect(find.text(question), findsOneWidget);
    });

    testApp('waits while another page is open', me: 'nermin', (
      tester,
      app,
    ) async {
      hasJustJoined(app);
      await app.open(tester, path: Links.sharing);
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      expect(find.text(question), findsNothing);
      app.router.pop();
      await tester.settle();
      await tester.pump(const Duration(seconds: 2));
      await tester.settle();
      expect(find.text(question), findsOneWidget);
    });

    testApp('and to nobody else', me: 'nermin', (tester, app) async {
      hasJustJoined(app, role: 'adult');
      await app.open(tester);
      await tester.pump(const Duration(seconds: 6));
      await tester.settle();
      expect(find.text(question), findsNothing);
    });
  });

  group('the switch in the settings of a person', () {
    Future<void> openSwitch(WidgetTester tester, TestApp app) async {
      app.replace.add(
        featureModulesProvider.overrideWith(
          (ref) => [
            ...featureModules,
            FeatureModule(
              name: 'sample',
              routes: [
                GoRoute(
                  path: '/sample',
                  builder: (_, _) => Consumer(
                    builder: (context, ref, _) => FbPage(
                      title: 'Nermin',
                      body: switch (ref.watch(memberProvider('nermin'))) {
                        null => const SizedBox.shrink(),
                        final nermin => BigButtonsSwitch(nermin),
                      },
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
      await app.open(tester, path: '/sample');
      await tester.settle();
    }

    testApp('an admin does it from their own phone', (tester, app) async {
      app.server.on(changeNermin, (_) {
        app.server.answer(
          'GET $familyPath',
          familyJson(
            change: {
              'nermin': {'simpleMode': true},
            },
          ),
        );
        return memberJson('nermin');
      });
      await openSwitch(tester, app);
      await tester.tap(find.text('Büyük butonlu mod'));
      await tester.settle();
      expect(app.server.called(changeNermin).single.body, {'simpleMode': true});
      expect(app.read(memberProvider('nermin'))!.simpleMode, isTrue);
      expect(app.path, '/sample', reason: 'It is about her phone');
    });

    testApp('without internet it goes back and says so', (tester, app) async {
      await openSwitch(tester, app);
      app.setOnline(false);
      await tester.tap(find.text('Büyük butonlu mod'));
      await tester.settle();
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      expect(
        tester
            .getSemantics(tile('Büyük butonlu mod'))
            .flagsCollection
            .isToggled,
        Tristate.isFalse,
      );
    });

    testApp('only whoever may change the profile sees it', (tester, app) async {
      final family = FamilyState.fromJson(familyJson());
      final row = app
          .read(featureModulesProvider)
          .expand((module) => module.personSettings)
          .where((setting) => setting.order == 60);
      expect(row, isNotEmpty);
      final asZeynep = FamilyState.fromJson(familyJson(me: 'zeynep'));
      final nermin = family.member('nermin')!;
      expect(row.any((one) => one.isVisible(family, nermin)), isTrue);
      expect(row.any((one) => one.isVisible(asZeynep, nermin)), isFalse);
      final invited = FamilyState.fromJson(
        familyJson(invited: [invitedJson('Elif')]),
      );
      final elif = invited.member('invited-elif')!;
      expect(row.any((one) => one.isVisible(invited, elif)), isFalse);
    });
  });
}
