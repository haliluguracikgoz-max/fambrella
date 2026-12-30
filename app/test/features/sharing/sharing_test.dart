import 'package:clock/clock.dart';

import '../../support/app.dart';
import 'shares.dart';

void main() {
  Finder switchOf(String label) => find.byWidgetPredicate(
    (widget) => widget is FbSwitch && widget.label == label,
  );
  Finder switchFor(TestApp app, String name) =>
      switchOf(app.l10n.sharingSwitchOne(name: name));
  bool isOn(WidgetTester tester, Finder finder) =>
      tester.widget<FbSwitch>(finder).value;
  double top(WidgetTester tester, String text) =>
      tester.getTopLeft(find.text(text)).dy;
  Finder button(String label) => find.widgetWithText(FbButton, label);
  bool isActive(WidgetTester tester, String label) =>
      tester.widget<FbButton>(button(label)).onPressed != null;

  group('the overview', () {
    testApp('answers in its title, and whoever does not see me stands below', (
      tester,
      app,
    ) async {
      teachShares(
        app,
        mine: {
          'mehmet': shareJson('off'),
          'nermin': shareJson('precise', temp: 'approximate', until: today(20)),
        },
        theirs: {'can': 'off'},
      );
      await app.open(tester, path: Links.sharing);
      await tester.settle();

      expect(find.text('Seni 3 kişi görüyor'), findsWidgets);
      expect(find.text('Sen de onları görüyorsun'), findsOneWidget);
      expect(find.text('Yaklaşık, akşama kadar'), findsOneWidget);
      expect(find.text('Kapalı'), findsOneWidget);
      expect(find.text('Konumunu kapattı'), findsOneWidget);
      final order = ['Zeynep', 'Nermin', 'Kemal', 'Mehmet', 'Can'];
      expect(
        [...order]..sort((a, b) => top(tester, a).compareTo(top(tester, b))),
        order,
      );
      // What I decide about Can is one thing, what he does another.
      expect(isOn(tester, switchFor(app, 'Can')), isTrue);
      expect(isOn(tester, switchFor(app, 'Mehmet')), isFalse);
    });

    testApp('switches on at once, the way it was', (tester, app) async {
      teachShares(
        app,
        mine: {
          'nermin': shareJson('approximate', temp: 'off', until: today(20)),
        },
      );
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      expect(find.text('Kapalı, akşama kadar'), findsOneWidget);

      await tester.tap(switchFor(app, 'Nermin'));
      await tester.pump();
      expect(find.text('Seni 5 kişi görüyor'), findsWidgets);
      expect(app.path, Links.sharing);
      await tester.settle();
      expect(find.text('Yaklaşık konum'), findsOneWidget);
      expect(changesOf(app), [
        [
          'nermin',
          {'temp': null},
        ],
      ]);
    });

    testApp('asks before showing more than anybody remembers', (
      tester,
      app,
    ) async {
      teachShares(app, mine: {'nermin': shareJson('off')});
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      await tester.tap(switchFor(app, 'Nermin'));
      await tester.settle();
      expect(app.path, '/sharing/nermin');
      expect(isActive(tester, 'Tam konum paylaş'), isTrue);
      expect(changesOf(app), isEmpty);
    });

    testApp('switches off only on the page that says what it means', (
      tester,
      app,
    ) async {
      teachShares(app);
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      await tester.tap(switchFor(app, 'Nermin'));
      await tester.settle();
      expect(find.text('Nermin seni nasıl görsün?'), findsOneWidget);
      expect(find.text('İkiniz de birbirinizi görmezsiniz'), findsOneWidget);
      expect(changesOf(app), isEmpty);

      await tester.tap(button('Kapat'));
      await tester.settle();
      expect(app.path, Links.sharing);
      expect(find.text('Seni 4 kişi görüyor'), findsWidgets);
      expect(changesOf(app), [
        [
          'nermin',
          {'mode': 'off'},
        ],
      ]);

      // And with one tap it is as before.
      await tester.tap(switchFor(app, 'Nermin'));
      await tester.settle();
      expect(app.path, Links.sharing);
      expect(find.text('Seni 5 kişi görüyor'), findsWidgets);
    });

    testApp('switches everybody off and on again', (tester, app) async {
      teachShares(app, mine: {'kemal': shareJson('off')});
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      final everybodySwitch = switchOf(app.l10n.sharingSwitchAll);
      expect(isOn(tester, everybodySwitch), isTrue);

      await tester.tap(everybodySwitch);
      await tester.settle();
      expect(find.text('Ailen seni nasıl görsün?'), findsOneWidget);
      await tester.tap(button('Konumunu herkese kapat'));
      await tester.settle();
      expect(find.text('Seni kimse görmüyor'), findsWidgets);
      expect(find.text('Sen de kimseyi görmüyorsun'), findsOneWidget);
      expect(isOn(tester, everybodySwitch), isFalse);

      await tester.tap(everybodySwitch);
      await tester.settle();
      expect(find.text('Seni 4 kişi görüyor'), findsWidgets);
      expect(isOn(tester, switchFor(app, 'Kemal')), isFalse);
    });

    testApp('takes a switch back when there is no internet', (
      tester,
      app,
    ) async {
      teachShares(
        app,
        mine: {'nermin': shareJson('precise', temp: 'off', until: today(20))},
      );
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      app.setOnline(false);
      await tester.tap(switchFor(app, 'Nermin'));
      await tester.settle();
      expect(isOn(tester, switchFor(app, 'Nermin')), isFalse);
      expect(find.text(app.l10n.coreOfflineTitle), findsWidgets);
      await tester.pump(const Duration(seconds: 4));
      await tester.settle();
    });

    testApp('promises nothing while this phone sends nothing', (
      tester,
      app,
    ) async {
      app.phone.location.setState(
        const TrackingState(
          TrackingMode.paused,
          reason: PauseReason.permission,
        ),
      );
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      expect(find.text('Şu an seni kimse görmüyor'), findsWidgets);
      expect(find.text('Sen onları görüyorsun'), findsOneWidget);
      expect(find.text('Konum izni kapalı'), findsOneWidget);
      // What was chosen stays as it is.
      expect(isOn(tester, switchFor(app, 'Nermin')), isTrue);

      // While the app is open they do see me.
      app.phone.location.setState(
        const TrackingState(
          TrackingMode.still,
          reason: PauseReason.backgroundPermission,
        ),
      );
      await tester.settle();
      expect(find.text('Seni 5 kişi görüyor'), findsWidgets);
      expect(find.text('Uygulama kapalıyken konumun gitmez'), findsOneWidget);

      app.phone.location.setState(const TrackingState(TrackingMode.still));
      await app.phone.core.pause();
      await tester.settle();
      expect(find.text('Şu an seni kimse görmüyor'), findsWidgets);
      expect(find.text('Koruma kapalı'), findsOneWidget);

      await app.phone.core.resume();
      app.phone.location.setState(
        const TrackingState(
          TrackingMode.paused,
          reason: PauseReason.permission,
        ),
      );
      await tester.settle();
      await tester.tap(find.text('Konuma izin ver'));
      await tester.settle();
      expect(app.path, Links.locationDisclosure);
    });

    testApp('has nobody to ask about at first', (tester, app) async {
      teachShares(app, who: ['ayse']);
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
      await app.open(tester, path: Links.sharing);
      await tester.settle();
      expect(find.text('Seni kim görsün?'), findsOneWidget);
      expect(find.byType(FbSwitch), findsNothing);
      await tester.tap(button(app.l10n.coreInvite));
      await tester.settle();
      expect(app.path, Links.inviteSomebody);
    });
  });

  group('the page about a person', () {
    testApp('says the whole decision on its button', (tester, app) async {
      teachShares(app);
      await app.open(tester, path: '/sharing/nermin');
      await tester.settle();
      // As it is. There is nothing to decide yet, and nothing to return to: chips that
      // do not react would look broken.
      expect(isActive(tester, 'Tam konum paylaş'), isFalse);
      expect(find.byType(FbChip), findsNothing);

      await tester.tap(find.text('Yaklaşık konum'));
      await tester.settle();
      expect(isActive(tester, 'Yaklaşık konum paylaş'), isTrue);
      expect(find.byType(FbChip), findsNWidgets(5));
      await tester.tap(find.text('Tam konum'));
      await tester.settle();
      expect(find.byType(FbChip), findsNothing);
      await tester.tap(find.text('Yaklaşık konum'));
      await tester.settle();
      await tester.tap(find.text('1 saat'));
      await tester.settle();
      await tester.tap(find.text('Kapalı'));
      await tester.settle();
      expect(isActive(tester, '1 saat kapat'), isTrue);
      await tester.tap(find.text('Yaklaşık konum'));
      await tester.settle();
      await tester.tap(find.text('Akşama kadar'));
      await tester.settle();
      await tester.tap(button('Akşama kadar yaklaşık paylaş'));
      await tester.settle();
      expect(changesOf(app), [
        [
          'nermin',
          {
            'temp': {'mode': 'approximate', 'until': today(20)},
          },
        ],
      ]);
    });

    testApp('counts the hour from the button and not from the choice', (
      tester,
      app,
    ) async {
      teachShares(app);
      await app.open(tester, path: '/sharing/nermin?mode=off');
      await tester.settle();
      await tester.tap(find.text('1 saat'));
      await tester.pump(const Duration(minutes: 5));
      final pressed = clock.now();
      await tester.tap(button('1 saat kapat'));
      await tester.settle();
      final body = changesOf(app).single.last! as Json;
      final until = body.object('temp', (temp) => temp.time('until'));
      expect(
        until.difference(pressed.add(const Duration(hours: 1))).inSeconds,
        0,
      );
    });

    testApp('takes a time from the clock', (tester, app) async {
      teachShares(app);
      await app.open(tester, path: '/sharing/nermin?mode=approximate');
      await tester.settle();
      await tester.tap(find.text('Saat seç'));
      await tester.settle();
      expect(find.text('Saat kaça kadar?'), findsOneWidget);
      await tester.tap(button(app.l10n.coreDone));
      await tester.settle();
      // Two hours from now, on a round minute.
      expect(find.text('Bitiş 11:40'), findsOneWidget);
      await tester.tap(button('Yaklaşık paylaş, bitiş 11:40'));
      await tester.settle();
      expect(changesOf(app).single.last, {
        'temp': {'mode': 'approximate', 'until': today(11, 40)},
      });
    });

    testApp('begins with what counts now, and can end it', (tester, app) async {
      teachShares(
        app,
        mine: {
          'nermin': shareJson(
            'precise',
            temp: 'approximate',
            until: today(17, 40),
          ),
        },
      );
      await app.open(tester, path: '/sharing/nermin');
      await tester.settle();
      expect(find.text('Bitiş 17:40'), findsOneWidget);
      expect(isActive(tester, 'Yaklaşık paylaş, bitiş 17:40'), isFalse);
      await tester.tap(find.text('Tam konum'));
      await tester.settle();
      await tester.tap(button('Tam konum paylaş'));
      await tester.settle();
      expect(changesOf(app).single.last, {'mode': 'precise'});
    });

    testApp('stays when nothing was changed for want of internet', (
      tester,
      app,
    ) async {
      teachShares(app);
      await app.open(tester, path: '/sharing/nermin?mode=off');
      await tester.settle();
      app.setOnline(false);
      await tester.tap(button('Kapat'));
      await tester.settle();
      expect(app.path, '/sharing/nermin');
      expect(
        find.text('Değişmedi. ${app.l10n.coreOfflineTitle}'),
        findsOneWidget,
      );
      expect(isActive(tester, 'Kapat'), isTrue);
    });

    testApp('says when the other one does not share', (tester, app) async {
      teachShares(app, theirs: {'kemal': 'off'});
      await app.open(tester, path: '/sharing/kemal');
      await tester.settle();
      expect(
        find.text(
          'Kemal konumunu kapattı. Yeniden açınca seçtiğin gibi görür.',
        ),
        findsOneWidget,
      );
    });

    testApp('knows when somebody has left meanwhile', (tester, app) async {
      await app.open(tester, path: '/sharing/somebody');
      await tester.settle();
      expect(find.byType(FbGone), findsOneWidget);
    });
  });

  group('a child', () {
    const hear = 'Yöneticilere haber verilir';

    testApp('reads before the button that the admins hear of it', (
      tester,
      app,
    ) async {
      teachShares(app, me: 'zeynep');
      await app.open(tester, path: '/sharing/ayse');
      await tester.settle();
      expect(find.text(hear), findsNothing);
      await tester.tap(find.text('Yaklaşık konum'));
      await tester.settle();
      expect(find.text(hear), findsOneWidget);
      await tester.tap(find.text('Tam konum'));
      await tester.settle();
      expect(find.text(hear), findsNothing);
    }, me: 'zeynep');

    testApp('reads nothing where no admin is concerned', (tester, app) async {
      teachShares(app, me: 'zeynep');
      await app.open(tester, path: '/sharing/can?mode=off');
      await tester.settle();
      expect(find.text(hear), findsNothing);
      expect(isActive(tester, 'Kapat'), isTrue);
    }, me: 'zeynep');

    testApp('hears that its first answer counts, also when it is off', (
      tester,
      app,
    ) async {
      teachShares(
        app,
        me: 'zeynep',
        mine: {'ayse': shareJson('off', chosen: false)},
      );
      await app.open(tester, path: '/sharing/ayse');
      await tester.settle();
      expect(find.text(hear), findsOneWidget);
      await tester.tap(button('Kapat'));
      await tester.settle();
      expect(changesOf(app), [
        [
          'ayse',
          {'mode': 'off'},
        ],
      ]);
      expect(app.path, isNot('/sharing/ayse'));
    }, me: 'zeynep');

    testApp('an adult hears nothing of the kind', (tester, app) async {
      teachShares(app);
      await app.open(tester, path: '/sharing/mehmet?mode=off');
      await tester.settle();
      expect(find.text(hear), findsNothing);
    });
  });

  testApp('the menu says who sees me', (tester, app) async {
    teachShares(app, theirs: {'kemal': 'off'});
    await app.open(tester, path: Links.menu);
    await tester.settle();
    expect(find.text('Seni 4 kişi görüyor'), findsOneWidget);
    await app.phone.core.pause();
    await tester.settle();
    expect(find.text('Şu an seni kimse görmüyor'), findsOneWidget);
    await tester.tap(find.text('Konum paylaşımı'));
    await tester.settle();
    expect(app.path, Links.sharing);
  });
}
