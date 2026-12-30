import 'package:fambrella/features/onboarding/data/steps.dart';

import '../../support/app.dart';
import 'newcomer.dart';

void main() {
  testApp('from the address to home with a new family', me: null, (
    tester,
    app,
  ) async {
    final server = Newcomer(app);
    app.phone.core.lacks(Guard.values);
    await app.open(tester, path: Links.welcome);

    await app.press(tester, app.l10n.authStart);
    await tester.enterText(find.byType(FbTextField), 'ayse@example.com');
    await app.press(tester, app.l10n.authSendCode);
    await tester.enterText(find.byType(FbCodeField), '482913');
    await tester.pumpAndSettle();
    expect(app.path, '/start/name');

    // Nothing can be sent before there is a name.
    expect(app.canPress(tester, app.l10n.coreContinue), isFalse);
    await tester.enterText(find.byType(FbTextField), 'Ayşe');
    await tester.pump();
    expect(find.text('Ayşe'), findsNWidgets(2), reason: 'also below the face');
    await app.press(tester, app.l10n.coreContinue);
    expect(server.user['displayName'], 'Ayşe');
    expect(app.path, '/start/family');
    expect(find.text('Merhaba Ayşe'), findsOne);

    await app.press(tester, app.l10n.onboardingCreate);
    await tester.enterText(find.byType(FbTextField), 'Bizimkiler');
    await tester.pump();
    await app.press(tester, app.l10n.onboardingNewDone);
    expect(server.families.single['name'], 'Bizimkiler');
    expect(app.read(activeFamilyProvider), server.families.single['id']);

    // A new family is empty. Asking somebody in can wait.
    expect(app.path, Links.inviteSomebody);
    await app.press(tester, app.l10n.coreNotNow);

    // Our own words come first, and Android is not asked before somebody has said yes.
    expect(app.path, '/start/location');
    expect(find.text(app.l10n.onboardingLocationMain), findsOne);
    expect(app.asked, isEmpty);
    await app.press(tester, app.l10n.coreContinue);
    expect(app.asked, ['location']);
    expect(find.text(app.l10n.onboardingLocationMain), findsOne);
    expect(find.text('Her zaman izin ver'), findsOne);
    await app.press(tester, app.l10n.onboardingLocationOpen);
    expect(app.asked, ['location', 'backgroundLocation']);

    expect(app.path, '/start/notifications');
    expect(find.text('1 / 3'), findsOne);
    await app.press(tester, app.l10n.onboardingNotifyYes);
    expect(app.path, '/start/battery');
    expect(find.text('2 / 3'), findsOne);
    await app.press(tester, app.l10n.onboardingBatteryYes);
    expect(app.path, '/start/sound');
    expect(find.text('3 / 3'), findsOne);
    await app.press(tester, app.l10n.onboardingSirenClose);
    await app.press(tester, app.l10n.onboardingSoundYes);
    expect(server.siren, 'close');
    expect(app.asked, [
      'location',
      'backgroundLocation',
      'notifications',
      'battery',
      'silentOverride',
    ]);

    expect(app.path, '/start/protected');
    expect(
      find.text(app.l10n.onboardingWorksAlone),
      findsOne,
      reason: 'nobody would hear an SOS yet',
    );
    // Only what no page has asked for.
    expect(find.text(app.l10n.onboardingLacksScreen), findsOne);
    expect(find.text(app.l10n.onboardingLacksAlarm), findsOne);
    expect(find.text(app.l10n.onboardingAllow), findsNWidgets(2));
    expect(
      find.text('Ücretsiz, son gün 5 Ocak. Kart gerekmez.'),
      FbBuild.billing ? findsOne : findsNothing,
    );
    await app.press(tester, app.l10n.onboardingEnter);
    expect(app.path, Links.home);
    expect(app.read(stageProvider), AppStage.ready);
  });

  testApp('from an invitation to home', me: null, (tester, app) async {
    final server = Newcomer(app)..invite('K7M4PX');
    app.phone.core.launchLink = 'https://www.fambrella.online/i/K7M4PX';
    app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
    await app.open(tester, path: Links.welcome);
    await tester.pumpAndSettle();
    // The welcome page says who is calling, and nothing has to be typed later.
    expect(find.text('Ayşe seni davet ediyor'), findsOne);
    expect(
      find.textContaining('Bizimkiler ailesine, aile büyüğü olarak'),
      findsOne,
    );
    expect(
      find.textContaining(app.l10n.authTrial),
      FbBuild.billing ? findsOne : findsNothing,
      reason: 'before anything is typed',
    );

    await app.signIn(tester, 'nermin@example.com');
    expect(app.path, '/start/name');
    expect(
      tester.widget<FbTextField>(find.byType(FbTextField)).controller!.text,
      'Nermin',
      reason: 'as the inviter has written it',
    );
    await app.press(tester, app.l10n.coreContinue);

    expect(app.path, Links.invite('K7M4PX'));
    expect(find.text(app.l10n.onboardingSeesBattery), findsOne);
    expect(find.text(app.l10n.onboardingToldElder), findsOne);
    await app.press(tester, app.l10n.onboardingAccept, settle: false);
    await tester.pump(const Duration(milliseconds: 300));
    expect(server.accepted, {'mode': 'off'}, reason: 'joining shares nothing');
    expect(find.text('Hoş geldin Nermin'), findsOne);
    await app.isWelcomed(tester);

    expect(find.text(app.l10n.onboardingShareTitle), findsOne);
    expect(find.text('3 kişiyle paylaş'), findsOne);
    await tester.tap(find.byType(FbSwitch).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Zeynep'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(app.l10n.onboardingApproximateMeans));
    await tester.pumpAndSettle();
    await app.press(tester, '2 kişiyle paylaş');
    expect(server.shares, {
      'mehmet': 'precise',
      'zeynep': 'approximate',
      'ayse': 'off',
    });

    expect(app.path, '/start/location');
    await app.press(tester, app.l10n.coreNotNow);
    expect(app.asked, isEmpty, reason: 'no is no');
    expect(app.path, '/start/sound', reason: 'the rest is allowed already');
    expect(find.text('1 / 1'), findsNothing);
    await app.press(tester, app.l10n.coreNotNow);
    expect(server.siren, isNull, reason: 'nothing was changed');

    expect(
      find.text(
        'SOS ve siren bu telefonda çalışıyor. Ailen nerede olduğunu göremez.',
      ),
      findsOne,
    );
    expect(
      find.text(app.l10n.onboardingAllow),
      findsNothing,
      reason: 'nobody is asked twice',
    );
    await app.press(tester, app.l10n.onboardingEnter);
    expect(app.path, Links.home);
  });

  group('closed in between', () {
    testApp('while choosing who sees me: the page comes back', (
      tester,
      app,
    ) async {
      final server = Newcomer(app, name: 'Nermin')..join();
      await app.settings.set('user.answered', 'name');
      await app.open(tester, path: Links.start, leadsTo: Links.startSharing);
      await app.press(tester, '3 kişiyle paylaş');
      expect(server.shares, hasLength(3));
      expect(app.path, isNot(Links.startSharing));
    });

    testApp('while the answers were on their way: the rest is asked', (
      tester,
      app,
    ) async {
      final server = Newcomer(app, name: 'Nermin')..join();
      server.shares['mehmet'] = 'approximate';
      await app.settings.set('user.answered', 'name');
      await app.open(tester, path: Links.start, leadsTo: Links.startSharing);
      expect(
        find.text(app.l10n.onboardingApproximate),
        findsOne,
        reason: 'what has arrived stays',
      );
      await app.press(tester, '3 kişiyle paylaş');
      expect(server.shares, {
        'mehmet': 'approximate',
        'ayse': 'precise',
        'zeynep': 'precise',
      });
      expect(app.server.called('PUT $familyPath/shares/mehmet'), isEmpty);
    });

    testApp('and answered on another phone: nobody is asked twice', (
      tester,
      app,
    ) async {
      final server = Newcomer(app, name: 'Nermin')..join();
      server.shares.addAll({
        'ayse': 'off',
        'mehmet': 'precise',
        'zeynep': 'precise',
      });
      app.phone.core.lacks([Guard.location]);
      await app.open(tester, path: Links.start, leadsTo: '/start/location');
      expect(app.server.called('PUT $familyPath/shares/ayse'), isEmpty);
    });

    testApp('while the internet is away: the question comes later', (
      tester,
      app,
    ) async {
      final server = Newcomer(app, name: 'Nermin')..join();
      app.phone.core.lacks([Guard.location]);
      await app.open(tester, path: Links.start, leadsTo: Links.startSharing);
      expect(find.text(app.l10n.coreNotNow), findsNothing);
      app.setOnline(false);
      await app.press(tester, '3 kişiyle paylaş');
      expect(server.shares, isEmpty);
      await app.press(tester, app.l10n.coreNotNow);
      expect(app.path, '/start/location');

      app.setOnline(true);
      app.read(setupDoneProvider.notifier).finish();
      await tester.pumpAndSettle();
      expect(app.path, Links.home);
      expect(find.text(app.l10n.onboardingShareOpen), findsOne);
    });

    testApp('between two permissions: nobody is asked twice', (
      tester,
      app,
    ) async {
      Newcomer(app, name: 'Ayşe').found('Bizimkiler');
      app.phone.core.lacks(Guard.values);
      await app.settings.set('user.answered', 'name,location,notifications');
      await app.open(tester, path: Links.start, leadsTo: '/start/battery');
      expect(find.text('2 / 3'), findsOne);
      // The arrow leads back to what was answered before the app was closed.
      await tester.tap(find.byTooltip(app.l10n.coreBack));
      await tester.pumpAndSettle();
      expect(app.path, '/start/notifications');
    });
  });

  testApp('whoever was inside before finds the open question on the map', (
    tester,
    app,
  ) async {
    final answers = <String, String>{};
    app.server.on(
      'GET $familyPath/shares',
      (_) => sharesJson(answers: answers),
    );
    for (final id in everybody) {
      app.server.on('PUT $familyPath/shares/$id', (request) {
        answers[id] = (request.body! as Json).str('mode');
        return null;
      });
    }
    await app.open(tester);
    await tester.pumpAndSettle();
    await app.press(tester, app.l10n.onboardingShareOpen);
    expect(app.path, Links.startSharing);
    await tester.tap(find.byTooltip(app.l10n.coreBack));
    await tester.pumpAndSettle();
    expect(app.path, Links.home);

    await app.press(tester, app.l10n.onboardingShareOpen);
    // Everybody but Elif, who is paid to care.
    await app.press(tester, '5 kişiyle paylaş');
    expect(answers, {
      for (final id in everybody)
        if (id != 'ayse') id: id == 'elif' ? 'off' : 'precise',
    });
    expect(app.path, Links.home);
    expect(find.text(app.l10n.onboardingShareOpen), findsNothing);
  });

  group('the question who sees me', () {
    void question(
      String description, {
      required bool isOpen,
      required Map<String, (String, {bool chosen})> mine,
      String me = 'ayse',
    }) => testData(description, me: me, (time, app) {
      app.server.answer(
        'GET $familyPath/shares',
        listToJson([
          for (final MapEntry(:key, value: (mode, :chosen)) in mine.entries)
            {
              'memberId': key,
              'mine': {'mode': mode, 'chosen': chosen, 'temp': null},
              'theirs': {'mode': 'precise'},
              'visible': mode != 'off',
            },
        ]),
      );
      final open = app.container.listen(openSharingProvider, (_, _) {});
      time.elapse(const Duration(seconds: 1));
      expect(open.read().value, isOpen);
    });

    question(
      'is open after joining',
      isOpen: true,
      mine: {
        'mehmet': ('off', chosen: false),
        'zeynep': ('off', chosen: false),
        'elif': ('off', chosen: false),
      },
    );
    question(
      'stays open when only half of the answers have arrived',
      isOpen: true,
      mine: {
        'mehmet': ('precise', chosen: true),
        'zeynep': ('off', chosen: false),
      },
    );
    question(
      'is closed by "nobody", too',
      isOpen: false,
      mine: {'mehmet': ('off', chosen: true), 'zeynep': ('off', chosen: true)},
    );
    question('is not there for somebody alone', isOpen: false, mine: {});
    question(
      'is not there for whoever began the family',
      isOpen: false,
      mine: {'mehmet': ('precise', chosen: false)},
    );
    question(
      'does not come back when somebody new gets my most careful answer',
      isOpen: false,
      mine: {
        'mehmet': ('off', chosen: true),
        'zeynep': ('precise', chosen: true),
        'nermin': ('off', chosen: false),
      },
    );
    question(
      'does not come back for somebody who came while I was invisible',
      isOpen: false,
      mine: {
        'mehmet': ('precise', chosen: false),
        'nermin': ('off', chosen: false),
      },
    );
    question(
      'is never about somebody who is paid to care',
      isOpen: false,
      mine: {
        'mehmet': ('precise', chosen: false),
        'elif': ('off', chosen: false),
      },
    );
    question(
      'is there for somebody who is paid to care, too',
      isOpen: true,
      me: 'elif',
      mine: {'nermin': ('off', chosen: false)},
    );
  });

  testApp('a child reads that the admins are told, before saying so', (
    tester,
    app,
  ) async {
    final server = Newcomer(app, name: 'Zeynep')..join(me: 'zeynep');
    await app.settings.set('user.answered', 'name');
    await app.open(tester, path: Links.start, leadsTo: Links.startSharing);
    final told = find.text(app.l10n.onboardingAdminsTold);
    expect(told, findsNothing);

    Future<void> turn(String name) async {
      await tester.tap(
        find.descendant(
          of: find.ancestor(of: find.text(name), matching: find.byType(FbRow)),
          matching: find.byType(FbSwitch),
        ),
      );
      await tester.pumpAndSettle();
    }

    await turn('Nermin');
    expect(told, findsNothing, reason: 'an elder is no admin');
    await turn('Ayşe');
    expect(told, findsOne);
    expect(server.shares, isEmpty, reason: 'nothing is sent before the button');
    await turn('Ayşe');
    expect(told, findsNothing);

    await turn('Ayşe');
    await app.press(tester, '1 kişiyle paylaş');
    expect(server.shares, {
      'mehmet': 'precise',
      'ayse': 'off',
      'nermin': 'off',
    }, reason: 'off is an answer, too');
    expect(server.shares.keys.first, 'mehmet', reason: 'off goes last');
  });

  testApp('everything refused still leads home', (tester, app) async {
    Newcomer(app, name: 'Ayşe').found('Bizimkiler');
    app.phone.core.lacks(Guard.values);
    await app.open(tester, path: Links.start, leadsTo: '/start/location');
    for (final path in [
      '/start/location',
      '/start/notifications',
      '/start/battery',
      '/start/sound',
    ]) {
      expect(app.path, path);
      await app.press(tester, app.l10n.coreNotNow);
    }
    expect(app.asked, isEmpty);
    expect(app.path, '/start/protected');
    expect(
      find.text(
        'Aileden biri katılınca SOS’un ona ulaşır. SOS ve siren bu telefona '
        'gelmez.',
      ),
      findsOne,
      reason: 'one thing, the weightiest',
    );
    for (final refused in [
      app.l10n.onboardingLacksNotifications,
      app.l10n.onboardingLacksBattery,
      app.l10n.onboardingLacksLocation,
      app.l10n.onboardingLacksSound,
    ]) {
      expect(find.text(refused), findsNothing, reason: 'no is no');
    }
    // Only what no page has asked for.
    expect(find.text(app.l10n.onboardingLacksScreen), findsOne);
    expect(find.text(app.l10n.onboardingLacksAlarm), findsOne);
    await app.press(tester, app.l10n.onboardingEnter);
    expect(app.path, Links.home);
  });

  testApp('a yes that Android has refused keeps its button', (
    tester,
    app,
  ) async {
    Newcomer(app, name: 'Ayşe').join(me: 'ayse');
    app.phone.core
      ..lacks(StartStep.values.expand(_guards))
      ..refuses = {Guard.backgroundLocation, Guard.battery};
    await app.settings.set('user.answered', 'name');
    await app.open(tester, path: Links.start, leadsTo: '/start/location');
    await app.press(tester, app.l10n.coreContinue);
    await app.press(tester, app.l10n.onboardingLocationOpen);
    // The last answer counts, also after going back.
    await app.press(tester, app.l10n.coreNotNow);
    await tester.tap(find.byTooltip(app.l10n.coreBack));
    await tester.pumpAndSettle();
    await app.press(tester, app.l10n.onboardingNotifyYes);
    await app.press(tester, app.l10n.onboardingBatteryYes);
    await app.press(tester, app.l10n.coreNotNow);
    expect(app.path, '/start/protected');
    expect(
      app.settings['user.answered'],
      'name,location,notifications,battery,sound:no',
    );
    expect(find.text(app.l10n.onboardingLacksNotifications), findsNothing);
    expect(find.text(app.l10n.onboardingLacksBattery), findsOne);
    expect(find.text(app.l10n.onboardingLacksBackgroundMeans), findsOne);
    expect(
      find.text(
        'Bu telefondan her an SOS gönderebilirsin. Rahatsız Etmeyin açıkken '
        'siren çalmayabilir.',
      ),
      findsOne,
    );

    // Allowed after all: the row goes, and so does what it meant.
    app.phone.core
      ..setGuard(Guard.battery, GuardState.ok)
      ..setGuard(Guard.silentOverride, GuardState.ok);
    await tester.pumpAndSettle();
    expect(find.text(app.l10n.onboardingWorksAlarms), findsOne);
    expect(find.text(app.l10n.onboardingAllow), findsOne);
  });

  testApp('a no to the second step says what the family sees', (
    tester,
    app,
  ) async {
    Newcomer(app, name: 'Ayşe').join(me: 'ayse');
    app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
    await app.settings.set('user.answered', 'name,sound');
    await app.open(tester, path: Links.start, leadsTo: '/start/location');
    await app.press(tester, app.l10n.coreContinue);
    await app.press(tester, app.l10n.coreNotNow);
    expect(app.path, '/start/protected');
    expect(
      find.text(
        'SOS ve siren bu telefonda çalışıyor. Ailen yerini yalnızca uygulama '
        'açıkken görür.',
      ),
      findsOne,
    );
    expect(find.text(app.l10n.onboardingAllow), findsNothing);
  });

  group('beside me while nobody has joined', () {
    Future<List<String>> names(
      WidgetTester tester,
      TestApp app,
      List<String> invited,
    ) async {
      Newcomer(app, name: 'Ayşe').found('Bizimkiler', invited: invited);
      await app.settings.set('user.answered', 'name,sound');
      await app.open(tester, path: Links.start, leadsTo: '/start/protected');
      expect(find.text(app.l10n.onboardingWorksAlone), findsOne);
      final umbrella = tester.widget<FbUmbrella>(find.byType(FbUmbrella));
      expect(umbrella.lit, 1);
      return [for (final place in umbrella.places) place!.name];
    }

    testApp('there is room', (tester, app) async {
      expect(await names(tester, app, const []), ['', 'Ayşe', '']);
    });

    testApp('hangs the ring of whoever is invited', (tester, app) async {
      expect(await names(tester, app, const ['Mehmet']), [
        'Mehmet',
        'Ayşe',
        '',
      ]);
      expect(find.byType(FbKeptPlace), findsOne);
    });
  });

  testApp('Android refuses: there is no second step', (tester, app) async {
    Newcomer(app, name: 'Ayşe').found('Bizimkiler');
    app.phone.core
      ..lacks(Guard.values)
      ..refuses = {Guard.location};
    await app.open(tester, path: Links.start, leadsTo: '/start/location');
    await app.press(tester, app.l10n.coreContinue);
    expect(app.asked, ['location']);
    expect(app.path, '/start/notifications');
  });

  group('an invitation', () {
    testApp('that is used, over or withdrawn says so', (tester, app) async {
      Newcomer(app, name: 'Nermin');
      app.server.answer('GET /invites/K7M4PX', {'valid': false});
      await app.open(tester, path: Links.start, leadsTo: '/start/family');
      await app.press(tester, app.l10n.onboardingHaveInvite);
      await tester.enterText(find.byType(FbCodeField), 'K7M4PX');
      await tester.pumpAndSettle();
      expect(find.text(app.l10n.onboardingCodeGone), findsOne);
      expect(app.path, '/start/code');
    });

    testApp('that ends while somebody reads it', (tester, app) async {
      Newcomer(app, name: 'Nermin').invite('K7M4PX');
      app.server.on(
        'POST /invites/K7M4PX/accept',
        (_) => throw const FakeError(422, 'invite_invalid'),
      );
      await app.open(tester, path: Links.start, leadsTo: '/start/family');
      await app.press(tester, app.l10n.onboardingHaveInvite);
      await tester.enterText(find.byType(FbCodeField), 'K7M4PX');
      await tester.pumpAndSettle();
      await app.press(tester, app.l10n.onboardingAccept);
      expect(find.text(app.l10n.coreInviteGone), findsOne);
      await app.press(tester, app.l10n.coreContinue);
      expect(app.path, '/start/family');
      expect(app.settings['app.invite'], isNull);
    });

    testApp('can be refused and is not shown again', (tester, app) async {
      final server = Newcomer(app, name: 'Nermin')..invite('K7M4PX');
      await app.settings.set('app.invite', 'K7M4PX');
      await app.open(tester, path: Links.start, leadsTo: '/i/K7M4PX');
      await app.press(tester, app.l10n.onboardingDecline);
      expect(app.path, '/start/family');
      expect(server.accepted, isNull);
      expect(app.settings['app.invite'], isNull);
    });

    testApp('survives a lost answer', (tester, app) async {
      final server = Newcomer(app, name: 'Nermin')..invite('K7M4PX');
      await app.settings.set('app.invite', 'K7M4PX');
      await app.open(tester, path: Links.start, leadsTo: '/i/K7M4PX');
      app.setOnline(false);
      await app.press(tester, app.l10n.onboardingAccept);
      expect(app.path, '/i/K7M4PX');
      app.setOnline(true);
      await app.press(tester, app.l10n.onboardingAccept, settle: false);
      await app.isWelcomed(tester);
      expect(server.accepted, isNotNull);
      expect(app.path, Links.startSharing);
    });
  });

  testApp('whoever is under 18 is led to the invitation instead', (
    tester,
    app,
  ) async {
    Newcomer(app, name: 'Can').isMinor();
    await app.open(tester, path: Links.start, leadsTo: '/start/family');
    await app.press(tester, app.l10n.onboardingCreate);
    final hint = find.text('18 yaşından küçüksen bir yetişkinden davet iste.');
    expect(hint, findsOne, reason: 'before anything is typed');
    await tester.enterText(find.byType(FbTextField), 'Bizimkiler');
    await tester.pump();
    await app.press(tester, app.l10n.onboardingNewDone);
    expect(find.text(Newcomer.adultsFound), findsOne);
    expect(hint, findsNothing, reason: 'one thing at a time');
    expect(find.text(app.l10n.onboardingNewDone), findsNothing);
    // The key on the keyboard leads into the refusal no second time either.
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(app.server.called('POST /families'), hasLength(1));

    // Another name is another try, for whoever thinks it was the name.
    await tester.enterText(find.byType(FbTextField), 'Yılmaz');
    await tester.pump();
    expect(hint, findsOne);
    expect(find.text(app.l10n.onboardingNewDone), findsOne);
    await app.press(tester, app.l10n.onboardingNewDone);
    await app.press(tester, app.l10n.onboardingHaveInvite);
    expect(app.path, Links.joinFamily);
  });

  testApp('a slow answer never makes two families', (tester, app) async {
    final server = Newcomer(app, name: 'Ayşe');
    await app.open(tester, path: Links.start, leadsTo: '/start/family');
    await app.press(tester, app.l10n.onboardingCreate);
    await tester.enterText(find.byType(FbTextField), 'Bizimkiler');
    await tester.pump();
    server.losesNextAnswer = true;
    await app.press(tester, app.l10n.onboardingNewDone);
    expect(app.path, '/start/new');
    await app.press(tester, app.l10n.onboardingNewDone);
    expect(server.families, hasLength(1));
    expect(app.path, Links.inviteSomebody);
  });

  testApp('a wrong address can be left before there is a name', me: null, (
    tester,
    app,
  ) async {
    Newcomer(app);
    await app.open(tester, path: Links.welcome);
    await app.signIn(tester, 'ayse@example.com');
    expect(app.path, '/start/name');
    await tester.tap(find.byTooltip(app.l10n.coreBack));
    await tester.pumpAndSettle();
    expect(find.textContaining('ayse@example.com'), findsOne);
    await app.press(tester, app.l10n.coreSignOut);
    expect(app.path, Links.welcome);
  });
}

/// What a step asks Android for.
List<Guard> _guards(StartStep step) => switch (step) {
  StartStep.location => [Guard.location, Guard.backgroundLocation],
  StartStep.notifications => [Guard.notifications],
  StartStep.battery => [Guard.battery],
  StartStep.sound => [Guard.silentOverride],
  _ => const [],
};
