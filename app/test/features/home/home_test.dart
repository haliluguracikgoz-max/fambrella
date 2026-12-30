import 'package:fambrella/app/feature_modules.dart';
import 'package:fambrella/core/map/drawn_map.dart';
import 'package:fambrella/features/home/ui/home_canopy.dart';
import 'package:fambrella/features/home/ui/home_sheet.dart';
import 'package:flutter/widgets.dart';

import '../../support/app.dart';
import '../family/family_samples.dart';
import '../sharing/shares.dart';
import 'family_days.dart';

void main() {
  FbMap map(WidgetTester tester) => tester.widget(find.byType(FbMap));

  /// The middle of what the sheet and the umbrella leave free.
  GeoPoint middle(WidgetTester tester) => map(tester).controller!.center.value!;

  /// On the sheet, not in the bar with the five places.
  final day = find.descendant(
    of: find.byType(HomeSheet),
    matching: find.text('Bugün'),
  );

  void light(TestApp app, String? id) =>
      app.read(litMemberProvider.notifier).light(id);

  Future<void> open(WidgetTester tester, TestApp app, {String? lit}) async {
    teachToday(app);
    await app.open(tester);
    await tester.settle();
    if (lit != null) light(app, lit);
    // The umbrella never rests during an emergency.
    await tester.settle();
    await tester.settle();
  }

  group('everybody', () {
    testApp('each has a row with the place, and I am not among them', (
      tester,
      app,
    ) async {
      await open(tester, app);
      expect(find.text('Zeynep okulda'), findsOneWidget);
      expect(find.text('Mehmet yolda'), findsOneWidget);
      expect(find.text('Ayşe işte'), findsNothing);
      await tester.drag(find.text('Zeynep okulda'), const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(find.text('Telefona ulaşılamıyor'), findsNothing);
      expect(find.text('Kemal'), findsWidgets);
    });

    testApp('a tap on a row lights that person, the x shows all again', (
      tester,
      app,
    ) async {
      await open(tester, app);
      await tester.tap(find.text('Zeynep okulda'));
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), 'zeynep');
      expect(find.text('Mehmet yolda'), findsNothing);
      expect(
        middle(tester).distanceTo(positions['zeynep']!),
        lessThan(60),
        reason: 'The map looks at her',
      );

      await tester.tap(find.bySemanticsLabel(app.l10n.coreClose));
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), isNull);
      expect(find.text('Mehmet yolda'), findsOneWidget);
      expect(middle(tester).distanceTo(positions['zeynep']!), greaterThan(500));
    });

    testApp('one row below them asks all how they are', (tester, app) async {
      await open(tester, app);
      final row = find.text('Herkese “Nasılsın?” diye sor');
      await tester.drag(find.text('Zeynep okulda'), const Offset(0, -300));
      await tester.pumpAndSettle();
      await tester.tap(row);
      await tester.settle();
      expect(app.path, Links.askEverybody);
    });

    testApp('of two there is only one to ask, on their own sheet', (
      tester,
      app,
    ) async {
      teachPhones(app, const {}, who: ['ayse', 'mehmet']);
      await open(tester, app);
      expect(find.text('Mehmet yolda'), findsOneWidget);
      expect(find.text('Herkese “Nasılsın?” diye sor'), findsNothing);
    });

    testApp('back shows all again before it leaves the app', (
      tester,
      app,
    ) async {
      await open(tester, app, lit: 'can');
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), isNull);
      expect(app.path, Links.home);
    });

    testApp('the umbrella lights and puts out', (tester, app) async {
      await open(tester, app);
      final panel = find.descendant(
        of: find.byType(FbCanopy),
        matching: find.text('Can'),
      );
      await tester.tap(panel);
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), 'can');
      await tester.tap(panel);
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), isNull);
    });
  });

  group('the map', () {
    testApp('follows whoever is lit', (tester, app) async {
      await open(tester, app, lit: 'mehmet');
      const next = GeoPoint(41.0530, 29.0350);
      app.server
        ..answer('GET $familyPath/locations', locationsWith({'mehmet': next}))
        ..emit('location.updated', {
          'memberId': 'mehmet',
          'point': {
            'at': ago(Duration.zero),
            'lat': next.lat,
            'lng': next.lng,
            'accuracy': 9.0,
            'motion': 'vehicle',
            'source': 'moving',
            'mock': false,
          },
          'approximate': false,
          'radiusM': null,
        });
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(next), lessThan(60));
    });

    testApp('rests while a finger has moved it, until somebody asks', (
      tester,
      app,
    ) async {
      await open(tester, app, lit: 'mehmet');
      expect(find.bySemanticsLabel('Haritayı ortala'), findsNothing);
      await tester.dragFrom(const Offset(180, 300), const Offset(80, 40));
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(positions['mehmet']!), greaterThan(100));

      await tester.tap(find.bySemanticsLabel('Haritayı ortala'));
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(positions['mehmet']!), lessThan(60));
      expect(find.bySemanticsLabel('Haritayı ortala'), findsNothing);
    });

    testApp('stays where it is while the family only takes a few steps', (
      tester,
      app,
    ) async {
      await open(tester, app);
      final before = middle(tester);
      app.server.answer(
        'GET $familyPath/locations',
        locationsWith({'can': positions['can']!.offset(120, 45)}),
      );
      await app.wait(tester, app.read(locationsProvider.notifier).refresh());
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(before), lessThan(1));

      app.server.answer(
        'GET $familyPath/locations',
        locationsWith({'can': positions['can']!.offset(30000, 90)}),
      );
      await app.wait(tester, app.read(locationsProvider.notifier).refresh());
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(before), greaterThan(5000));
    });

    testApp('shows the family and not the way to somebody abroad', (
      tester,
      app,
    ) async {
      const berlin = GeoPoint(52.52, 13.405);
      app.server.answer(
        'GET $familyPath/locations',
        locationsWith({'mehmet': berlin}),
      );
      await open(tester, app);
      expect(middle(tester).distanceTo(positions['nermin']!), lessThan(9000));
      final people = map(tester).items.whereType<MapPerson>();
      expect(
        [
          for (final person in people)
            if (person.isFarAway) person.name,
        ],
        ['Mehmet'],
      );

      light(app, 'mehmet');
      await tester.pumpAndSettle();
      expect(middle(tester).distanceTo(berlin), lessThan(60));
    });

    testApp('looks below a banner, so that nobody stands behind it', (
      tester,
      app,
    ) async {
      await open(tester, app);
      final before = map(tester).padding.top;
      app.setOnline(false);
      await tester.settle();
      final banner = tester.getBottomLeft(find.byType(FbBanner)).dy;
      expect(map(tester).padding.top, closeTo(banner, 1));
      app.setOnline(true);
      await tester.settle();
      expect(map(tester).padding.top, before);
    });

    testApp(
      'keeps its room from the list when there are two strips in large letters',
      look: Look.trHuge,
      (tester, app) async {
        double free() {
          final FbMap(:padding) = map(tester);
          return tester.getSize(find.byType(FbMap)).height - padding.vertical;
        }

        app.server.checkins([
          checkinJson(from: ['mehmet'], to: 'ayse'),
        ]);
        await open(tester, app);
        final before = map(tester).padding.bottom;
        app.setOnline(false);
        await tester.settle();
        expect(find.byType(PeopleBanner), findsOneWidget);
        expect(find.byType(FbBanner), findsOneWidget);
        expect(free(), greaterThan(119));
        expect(map(tester).padding.bottom, lessThan(before));
      },
    );

    testApp('looks above the list when that is pulled up a little', (
      tester,
      app,
    ) async {
      await open(tester, app);
      final before = map(tester).padding.bottom;
      await tester.drag(find.text('Zeynep okulda'), const Offset(0, -300));
      await tester.pumpAndSettle();
      final sheet = tester.getTopLeft(
        find.descendant(
          of: find.byType(HomeSheet),
          matching: find.byType(FbHandle),
        ),
      );
      final size = tester.getSize(find.byType(FbMap));
      final padding = map(tester).padding.bottom;
      expect(padding, greaterThan(before));
      expect(size.height - padding, closeTo(sheet.dy, 16));
      expectTouchable(tester);
    });

    testApp('leaves the screen to the list when it cannot load', (
      tester,
      app,
    ) async {
      app.replace.add(
        mapBuilderProvider.overrideWithValue((setup) {
          setup.controller?.hasFailed.value = true;
          return DrawnMap(setup);
        }),
      );
      await open(tester, app);
      expect(
        tester.getTopLeft(find.text('Mehmet yolda')).dy,
        lessThan(200),
        reason: 'The list begins right below the umbrella',
      );
    });

    testApp('asks the phones only while it is on screen', (tester, app) async {
      await open(tester, app);
      List<Object?> asked() => [
        for (final message in app.server.sockets.last.heard)
          if (message['type'] == 'watch') message['on'],
      ];
      expect(asked(), [true]);
      app.router.go(Links.menu);
      await tester.pumpAndSettle();
      expect(asked(), [true, false]);
      app.router.go(Links.home);
      await tester.pumpAndSettle();
      expect(asked(), [true, false, true]);
    });
  });

  for (final (how, by) in const [
    ('an hour fast', Duration(hours: 1)),
    ('an hour slow', Duration(hours: -1)),
    ('a day fast', Duration(days: 1)),
    ('a day slow', Duration(days: -1)),
  ]) {
    testApp('on a phone that is $how everything is as old as it is', (
      tester,
      app,
    ) async {
      app
        ..phoneIsOffBy = by
        ..phone.core.setClockAhead(-by);
      teachPhones(app, {
        'zeynep': presenceJson('ok', place: 'school'),
        'nermin': presenceJson(
          'ok',
          place: 'grandparents',
          since: const Duration(hours: 14),
        ),
        'can': presenceJson(
          'ok',
          place: 'school',
          seen: const Duration(minutes: 40),
        ),
      });
      await open(tester, app);
      Finder row(String title, String words) => find.descendant(
        of: find.widgetWithText(MemberRow, title, skipOffstage: false),
        matching: find.textContaining(words, skipOffstage: false),
      );
      await tester.drag(find.text('Zeynep okulda'), const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(row('Zeynep okulda', '1 saattir'), findsOneWidget);
      expect(row('Nermin', 'dünden beri'), findsOneWidget);
      expect(row('Can', '40 dk önce'), findsOneWidget);

      // Nothing more is heard, so nobody is said to be there now.
      app.setOnline(false);
      await tester.pump(const Duration(minutes: 31));
      await tester.settle();
      expect(row('Zeynep', '32 dk önce'), findsOneWidget);
      expect(row('Can', '1 saat önce'), findsOneWidget);
    });
  }

  group('somebody', () {
    testApp('has the day so far, and it leads to the whole day', (
      tester,
      app,
    ) async {
      await open(tester, app, lit: 'zeynep');
      expect(find.text('Zeynep okulda'), findsOneWidget);
      await tester.tap(day);
      await tester.pumpAndSettle();
      expect(app.path, Links.memberHistory('zeynep'));
    });

    testApp('the title leads to the page of the person', (tester, app) async {
      await open(tester, app, lit: 'zeynep');
      await tester.tap(find.text('Zeynep okulda'));
      await tester.pumpAndSettle();
      expect(app.path, Links.person('zeynep'));
    });

    testApp('who hides has no day and no reason', (tester, app) async {
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(hidden: {'can': 'them'}),
      );
      teachPhones(app, {'can': presenceJson('ok')});
      await open(tester, app, lit: 'can');
      expect(find.text('Konum kapalı'), findsOneWidget);
      expect(day, findsNothing);
      expect(find.text('Yeniden paylaş'), findsNothing);
      expect(app.server.called('GET $familyPath/members/can/history'), isEmpty);
    });

    testApp('whom I have hidden from sees me again after one tap', (
      tester,
      app,
    ) async {
      teachShares(
        app,
        mine: {'can': shareJson('precise', temp: 'off', until: today(20))},
      );
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(hidden: {'can': 'me'}),
      );
      await open(tester, app, lit: 'can');
      expect(
        find.text('İkiniz de birbirinizi yeniden görürsünüz'),
        findsOneWidget,
      );
      await tester.tap(find.text('Yeniden paylaş'));
      await tester.pumpAndSettle();
      expect(changesOf(app), [
        [
          'can',
          {'temp': null},
        ],
      ]);
    });

    testApp('it says so when they have switched theirs off too', (
      tester,
      app,
    ) async {
      teachShares(app, mine: {'can': shareJson('off')}, theirs: {'can': 'off'});
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(hidden: {'can': 'me'}),
      );
      await open(tester, app, lit: 'can');
      expect(find.text('O da konumunu kapattı'), findsOneWidget);
    });

    testApp('an approximate position is a circle and has no day', (
      tester,
      app,
    ) async {
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(approximate: {'can': 1500}),
      );
      await open(tester, app, lit: 'can');
      expect(find.textContaining('Bu dairenin içinde'), findsOneWidget);
      expect(day, findsNothing);
      expect(find.text('Yol tarifi'), findsNothing);
    });

    testApp('without protection a call comes first', (tester, app) async {
      teachPhones(app, {
        'kemal': presenceJson('paused', seen: const Duration(hours: 2)),
      });
      await open(tester, app, lit: 'kemal');
      expect(find.textContaining('Koruma kapalı, 2 saattir'), findsOneWidget);
      expect(find.widgetWithText(FbButton, 'Ara'), findsOneWidget);
      expect(
        find.text(
          'Siren ve “Nasılsın?” şu an ona ulaşmaz. SOS’u yine çalışır.',
        ),
        findsOneWidget,
      );
    });

    testApp('on whose phone Fambrella is off stands nowhere on the map', (
      tester,
      app,
    ) async {
      teachPhones(app, {
        'kemal': presenceJson(
          'paused',
          seen: const Duration(days: 2),
          off: true,
        ),
      });
      await open(tester, app, lit: 'kemal');
      expect(
        find.textContaining('Fambrella telefonunda kapalı, 2 gündür'),
        findsOneWidget,
      );
      expect(find.widgetWithText(FbButton, 'Ara'), findsOneWidget);
      expect(find.widgetWithText(FbButton, 'SMS'), findsOneWidget);
      expect(find.text('Mesaj'), findsNothing);
      expect(find.text(app.l10n.coreAppOffMeans), findsOneWidget);
      expect(day, findsNothing);
      expect([
        for (final person in map(tester).items.whereType<MapPerson>())
          person.name,
      ], isNot(contains('Kemal')));
    });

    testApp('nobody relies on an SOS that no longer gets through', (
      tester,
      app,
    ) async {
      // Mine is paid, so I could call for help myself. That says nothing about Kemal.
      app.server.answer('GET /me', {
        'user': userJson(),
        'memberships': [membershipJson()],
        'licence': licenceJson(state: 'active', alarmsWhenOff: false),
      });
      teachPhones(app, {'kemal': presenceJson('paused', off: true)});
      await open(tester, app, lit: 'kemal');
      expect(find.text(app.l10n.coreAppOffMeansAll), findsOneWidget);
      expect(find.text(app.l10n.coreAppOffMeans), findsNothing);
    });

    testApp('an emergency of somebody whose Fambrella is off is on the map', (
      tester,
      app,
    ) async {
      teachPhones(app, {'kemal': presenceJson('sos', off: true)});
      await open(tester, app);
      expect([
        for (final person in map(tester).items.whereType<MapPerson>())
          person.name,
      ], contains('Kemal'));
    });

    testApp('who is not in the family any more is told about once', (
      tester,
      app,
    ) async {
      await open(tester, app, lit: 'stranger');
      expect(find.text('Bu kişi artık ailede değil'), findsOneWidget);
      expect(app.read(litMemberProvider), isNull);
      await tester.pumpAndSettle(const Duration(seconds: 6));
    });

    testApp('who has only just joined is found', (tester, app) async {
      await open(tester, app);
      app.server
        ..answer('GET $familyPath', familyJson(who: [...everybody, 'elif']))
        ..answer(
          'GET $familyPath/locations',
          locationsJson(who: [...everybody, 'elif']),
        );
      light(app, 'elif');
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), 'elif');
      expect(find.text('Bu kişi artık ailede değil'), findsNothing);
    });

    testApp('who is invited waits on the page of the family', (
      tester,
      app,
    ) async {
      teachPhones(app, const {}, invited: [invitedJson('Elif')]);
      await open(tester, app, lit: 'invited-elif');
      expect(app.path, Links.family);
    });
  });

  group('me', () {
    testApp('I see where I am and who sees me', (tester, app) async {
      await open(tester, app, lit: 'ayse');
      expect(find.text('Buradasın'), findsOneWidget);
      expect(find.textContaining('Ofis, 49 dakikadır'), findsOneWidget);
      expect(find.textContaining('Seni 5 kişi görüyor'), findsOneWidget);
    });

    testApp('four things I can do for myself, in one row', (tester, app) async {
      await open(tester, app, lit: 'ayse');
      final actions = find.byType(FbRoundAction);
      expect(
        [
          for (final action in tester.widgetList<FbRoundAction>(actions))
            action.label,
        ],
        ['Yola çık', 'İyiyim', 'Sayaç', 'Paylaşım'],
      );
      expect({
        for (var i = 0; i < 4; i++) tester.getTopLeft(actions.at(i)).dy,
      }, hasLength(1));
      await tester.tap(find.text('Yola çık'));
      await tester.settle();
      expect(app.path, Links.setOff());
    });

    for (final look in [Look.tr, Look.trDark]) {
      testApp('a question to me is yellow up to the edge, $look', look: look, (
        tester,
        app,
      ) async {
        final isAsked = StateProvider((ref) => false);
        app.replace.add(
          featureModulesProvider.overrideWithValue([
            for (final module in featureModules)
              if (module.name != 'trips') module,
            FeatureModule(
              name: 'asks',
              personCard: (_, ref, member) {
                if (member.id != 'ayse') return null;
                const card = SizedBox(height: 200);
                return ref.watch(isAsked) ? const SunCard(child: card) : card;
              },
            ),
          ]),
        );
        await open(tester, app, lit: 'ayse');
        Color? cross() => tester
            .widget<FbIconButton>(find.widgetWithIcon(FbIconButton, FbIcons.x))
            .color;
        Color? handle() => tester
            .widget<FbHandle>(
              find.descendant(
                of: find.byType(HomeSheet),
                matching: find.byType(FbHandle),
              ),
            )
            .color;
        expect((cross(), handle()), (null, null));

        app.read(isAsked.notifier).state = true;
        await tester.settle();
        final colors = tester.element(find.byType(HomeSheet)).colors;
        expect((cross(), handle()), (colors.onSun, colors.onSun));
        expect(
          tester.widget<FbMapSheet>(find.byType(FbMapSheet)).beginsWithSun,
          isTrue,
        );
      });
    }

    testApp('my own battery is no news, an emergency of mine is', (
      tester,
      app,
    ) async {
      FbPersonState mine() => tester
          .widget<FbCanopy>(find.byType(FbCanopy))
          .people
          .firstWhere((person) => person.id == 'ayse')
          .state;
      teachPhones(app, {'ayse': presenceJson('low_battery', battery: 9)});
      await open(tester, app);
      expect(mine(), FbPersonState.ok);
      teachPhones(app, {'ayse': presenceJson('sos')});
      await app.wait(tester, app.read(familyProvider.notifier).refresh());
      await tester.settle();
      expect(mine(), FbPersonState.sos);
    });
  });

  group('while the protection is off here', () {
    testApp('the umbrella is rolled up until I switch it on', (
      tester,
      app,
    ) async {
      await app.phone.core.pause();
      await open(tester, app);
      expect(find.byType(FbCanopy), findsNothing);
      expect(find.text('Koruma kapalı'), findsOneWidget);
      expect([
        for (final person in map(tester).items.whereType<MapPerson>())
          person.name,
      ], isNot(contains('Ayşe')));

      await tester.tap(find.text('Korumayı aç'));
      await tester.pumpAndSettle();
      expect(app.phone.core.calls, contains('resume'));
      expect(find.byType(FbCanopy), findsOneWidget);
      expect(find.text('Koruma kapalı'), findsNothing);
    });

    testApp('I still see everybody else', (tester, app) async {
      await app.phone.core.pause();
      await open(tester, app);
      await tester.tap(find.text('Zeynep okulda'));
      await tester.pumpAndSettle();
      expect(app.read(litMemberProvider), 'zeynep');
      expect(find.text('Korumayı aç'), findsNothing);
    });
  });

  group('alone', () {
    void onlyMe(
      TestApp app, {
      List<Json> invited = const [],
      List<Json> invites = const [],
    }) {
      teachPhones(app, const {}, who: ['ayse'], invited: invited);
      app.server
        ..answer('GET $familyPath/locations', locationsJson(who: ['ayse']))
        ..answer('GET $invitesPath', listToJson(invites));
    }

    testApp('whose place is ready, and the way back to the invitation', (
      tester,
      app,
    ) async {
      onlyMe(app, invited: [invitedJson('Selin')]);
      await open(tester, app);
      expect(find.text('Şemsiyenin altında yer var'), findsNothing);
      expect(find.text('Aileden birini davet et'), findsNothing);
      expect(find.text('Selin için yer hazır'), findsOneWidget);
      await tester.tap(find.text('Daveti aç'));
      await tester.pumpAndSettle();
      expect(app.path, Links.invitation(selin));
    });

    testApp(
      'the ring with a letter opens its invitation, the empty one asks for '
      'the next',
      (tester, app) async {
        onlyMe(app, invited: [invitedJson('Selin')]);
        await open(tester, app);
        await tester.tap(
          find.bySemanticsLabel('Selin. ${app.l10n.coreInvited}'),
        );
        await tester.pumpAndSettle();
        expect(app.path, Links.invitation(selin));
        app.router.pop();
        await tester.pumpAndSettle();
        await tester.tap(find.bySemanticsLabel(app.l10n.coreInvite));
        await tester.pumpAndSettle();
        expect(app.path, Links.inviteSomebody);
      },
    );

    testApp('several invitations are all in the family', (tester, app) async {
      onlyMe(app, invited: [invitedJson('Selin'), invitedJson('Mehmet')]);
      await open(tester, app);
      expect(find.text('Selin ve Mehmet için yer hazır'), findsOneWidget);
      await tester.tap(find.text('Davetleri aç'));
      await tester.pumpAndSettle();
      expect(app.path, Links.family);
    });

    testApp('an invitation without a name counts as long as it is open', (
      tester,
      app,
    ) async {
      onlyMe(app, invites: [inviteJson()]);
      await open(tester, app);
      expect(find.text('Davet hazır'), findsOneWidget);
      await tester.tap(find.text('Daveti aç'));
      await tester.pumpAndSettle();
      expect(app.path, Links.invitation('invite-1'));
    });

    testApp('one that is over does not', (tester, app) async {
      onlyMe(app, invites: [inviteJson(left: const Duration(hours: -1))]);
      await open(tester, app);
      expect(find.text('Şemsiyenin altında yer var'), findsOneWidget);
    });

    testApp('there is room under the umbrella', (tester, app) async {
      onlyMe(app);
      await open(tester, app);
      expect(
        tester.widget<HomeCanopy>(find.byType(HomeCanopy)).umbrella,
        HomeUmbrella.alone,
      );
      expect(find.text('Şemsiyenin altında yer var'), findsOneWidget);
      await tester.tap(find.text('Aileden birini davet et'));
      await tester.pumpAndSettle();
      expect(app.path, Links.inviteSomebody);
    });

    testApp('with the first person the family umbrella opens', (
      tester,
      app,
    ) async {
      teachPhones(app, const {}, who: ['ayse']);
      await open(tester, app);
      teachPhones(app, const {}, who: ['ayse', 'mehmet']);
      await app.wait(tester, app.read(familyProvider.notifier).refresh());
      await tester.pumpAndSettle();
      expect(find.byType(FbCanopy), findsOneWidget);
      expect(find.text('Şemsiyenin altında yer var'), findsNothing);
    });
  });
}
