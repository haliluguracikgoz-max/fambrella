import 'dart:async';
import 'dart:convert';

import 'package:fambrella/app/app_controller.dart';
import 'package:fambrella/app/link_opener.dart';

import '../support/app.dart';

void main() {
  group('gate', () {
    test('lets everybody call for help, however far they have come', () {
      for (final stage in AppStage.values) {
        expect(gate(stage, Links.emergency), isNull, reason: '$stage');
        expect(gate(stage, Links.sos('1')), isNull, reason: '$stage');
      }
    });

    test('shows nothing of the family to somebody who is not signed in', () {
      for (final path in [
        Links.home,
        Links.today,
        Links.member('mehmet'),
        Links.sharing,
        Links.settings,
        Links.start,
        Links.opening,
        // The welcome page itself says who invites, see `keptInviteProvider`.
        Links.invite('K7M4QX'),
      ]) {
        expect(gate(AppStage.signedOut, path), Links.welcome, reason: path);
      }
      expect(gate(AppStage.signedOut, Links.signIn), isNull);
    });

    test('waits while the families are not known', () {
      expect(gate(AppStage.opening, Links.home), Links.opening);
      expect(gate(AppStage.opening, Links.opening), isNull);
    });

    test(
      'without a licence only the way back in, the data and the way out',
      () {
        for (final path in [
          Links.home,
          Links.today,
          Links.menu,
          Links.simple,
          Links.opening,
          Links.member('mehmet'),
          Links.inviteSomebody,
          Links.invite('K7M4QX'),
          Links.newFamily,
          Links.sharing,
        ]) {
          expect(gate(AppStage.closed, path), Links.licence, reason: path);
        }
        for (final path in [
          Links.licence,
          Links.settings,
          '${Links.settings}/delete',
          Links.devices,
          Links.family,
          Links.handover('yilmaz'),
          // What was running when it ended runs to its end.
          Links.checkin('1'),
          Links.timer('1'),
        ]) {
          expect(gate(AppStage.closed, path), isNull, reason: path);
        }
      },
    );

    test('whoever has not finished yet may look at the subscription', () {
      for (final stage in [
        AppStage.noFamily,
        AppStage.setup,
        AppStage.simple,
        AppStage.ready,
      ]) {
        expect(gate(stage, Links.licence), isNull, reason: '$stage');
      }
    });

    test('asks for a family first', () {
      expect(gate(AppStage.noFamily, Links.home), Links.start);
      expect(gate(AppStage.noFamily, '${Links.start}/join'), isNull);
      expect(gate(AppStage.noFamily, Links.invite('K7M4QX')), isNull);
      expect(gate(AppStage.noFamily, Links.settings), isNull);
      // A sign-in on another phone concerns them as well.
      expect(gate(AppStage.noFamily, Links.devices), isNull);
    });

    test('lets the setup explain the position, and others be answered', () {
      expect(gate(AppStage.setup, Links.home), Links.start);
      expect(gate(AppStage.setup, Links.locationDisclosure), isNull);
      expect(gate(AppStage.setup, Links.smsDisclosure), isNull);
      expect(gate(AppStage.setup, Links.devices), isNull);
      expect(gate(AppStage.setup, Links.checkin('1')), isNull);
      expect(gate(AppStage.setup, Links.timer('1')), isNull);
    });

    group('keeps whoever has the big buttons inside:', () {
      String? big(String path) => gate(AppStage.simple, path);

      test('what has no big page leads to the large tiles', () {
        for (final path in [
          Links.home,
          Links.menu,
          Links.settings,
          Links.sharing,
          Links.protection,
          Links.devices,
          Links.mood,
          Links.event('1'),
          Links.list('1'),
          Links.trip('1'),
          Links.welcome,
        ]) {
          expect(big(path), Links.simple, reason: path);
        }
        expect(big(Links.simple), isNull);
      });

      test('what has one opens there', () {
        expect(big(Links.chat('1')), '/simple/chat/1');
        expect(big(Links.messages), '/simple/chat');
        expect(big(Links.today), '/simple/meds');
        expect(big(Links.med('1')), '/simple/meds');
        expect(big(Links.member('zeynep')), '/simple/call');
        expect(big(Links.memberHistory('zeynep')), '/simple/call');
        expect(big(Links.health), '/simple/health');
        expect(big('${Links.health}/zeynep'), Links.simple);
        for (final path in [
          '/simple/chat/1',
          '/simple/meds',
          '/simple/call',
          '/simple/health',
        ]) {
          expect(big(path), isNull, reason: path);
          expect(gate(AppStage.ready, path), Links.home, reason: path);
        }
      });

      test('who asks for them comes through', () {
        for (final path in [
          Links.checkin('1'),
          Links.timer('1'),
          Links.healthConsent,
          Links.locationDisclosure,
          Links.invite('K7M4QX'),
        ]) {
          expect(big(path), isNull, reason: path);
        }
      });
    });

    test('leads whoever is inside past the entrance', () {
      expect(gate(AppStage.ready, Links.welcome), Links.home);
      expect(gate(AppStage.ready, Links.simple), Links.home);
      expect(gate(AppStage.ready, Links.home), isNull);
      expect(gate(AppStage.ready, Links.invite('K7M4QX')), isNull);
      expect(gate(AppStage.ready, Links.start), Links.home);
      expect(gate(AppStage.ready, '${Links.start}/location'), Links.home);
    });

    test('lets whoever is inside come into one more family', () {
      for (final path in [
        Links.newFamily,
        Links.joinFamily,
        Links.startSharing,
      ]) {
        expect(gate(AppStage.ready, path), isNull, reason: path);
        expect(gate(AppStage.simple, path), isNull, reason: path);
        expect(gate(AppStage.setup, path), isNull, reason: path);
        expect(gate(AppStage.signedOut, path), Links.welcome, reason: path);
      }
    });

    test('does not mistake one address for another', () {
      expect(gate(AppStage.signedOut, '/invitations'), Links.welcome);
      expect(gate(AppStage.signedOut, '/sosyal'), Links.welcome);
      expect(gate(AppStage.signedOut, '/emergency-contacts'), Links.welcome);
    });
  });

  group('Links.parse', () {
    String? parse(String text) =>
        Links.parse(text, siteHost: 'www.fambrella.online');

    test('reads the three shapes of a link', () {
      expect(parse('fambrella://sos/1'), '/sos/1');
      expect(parse('fambrella:///today'), '/today');
      expect(parse('fambrella://consent/health'), '/consent/health');
      expect(parse('https://www.fambrella.online/i/K7M4QX'), '/i/K7M4QX');
      expect(parse('https://www.fambrella.online/i/K7M4QX/'), '/i/K7M4QX');
      expect(parse('/member/mehmet/history'), '/member/mehmet/history');
    });

    test('knows every address of the contract', () {
      for (final path in [
        Links.home,
        Links.member('1'),
        Links.memberHistory('1'),
        Links.person('1'),
        Links.sos('1'),
        Links.checkin('1'),
        Links.chat('1'),
        Links.med('1'),
        Links.event('1'),
        Links.list('1'),
        Links.place('1'),
        Links.trip('1'),
        Links.timer('1'),
        Links.today,
        Links.mood,
        Links.protection,
        Links.sharing,
        Links.devices,
        Links.family,
        Links.healthConsent,
        Links.invite('K7M4QX'),
      ]) {
        expect(parse('fambrella:/$path'), path);
      }
    });

    test('refuses what is not ours', () {
      for (final text in [
        'https://elsewhere.example.com/sos/1',
        'http://www.fambrella.online/sos/1',
        'https://www.fambrella.online.example.com/i/K7M4QX',
        'https://www.fambrella.online@elsewhere.example.com/i/K7M4QX',
        '//elsewhere.example.com/sos/1',
        'fambrella://settings',
        'fambrella://sign-in',
        'fambrella://sos/1/2',
        'fambrella://sos/1%2F2',
        'fambrella://member/mehmet/settings',
        // It asks everybody the moment it opens.
        'fambrella://ask',
        'fambrella://family/invite',
        'javascript:alert(1)',
        '',
        '::',
      ]) {
        expect(parse(text), isNull, reason: text);
      }
    });

    test('drops everything behind the address', () {
      expect(parse('fambrella://i/K7M4QX?next=/settings'), '/i/K7M4QX');
      expect(parse('fambrella://sos/1#/settings'), '/sos/1');
    });

    test('knows the family a link belongs to', () {
      expect(parse('fambrella://checkins/1?family=2'), '/checkins/1');
      expect(Links.familyIn('fambrella://checkins/1?family=2'), '2');
      expect(Links.familyIn('/today?x=1&family=a-b_c&y'), 'a-b_c');
      for (final text in [
        '/checkins/1',
        '/checkins/1?family=',
        '/checkins/1?family=2%2F..%2F3',
        '/checkins/1?myfamily=2',
        '/checkins/1?family=%FF',
        '::',
      ]) {
        expect(Links.familyIn(text), isNull, reason: text);
      }
    });
  });

  testApp('another app that starts ours does not choose the page', (
    tester,
    app,
  ) async {
    tester.platformDispatcher.defaultRouteNameTestValue = Links.askEverybody;
    await app.open(tester);
    await tester.settle();
    expect(app.path, Links.home);
  });

  group('a link from outside', () {
    testApp('opens its page', (tester, app) async {
      await app.open(tester);
      app.read(linkOpenerProvider).open('fambrella://sharing');
      await tester.pumpAndSettle();
      expect(app.path, Links.sharing);
    });

    testApp('waits until somebody has signed in', me: null, (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.welcome);
      app.read(linkOpenerProvider).open('fambrella://member/mehmet');
      await tester.pumpAndSettle();
      expect(app.path, Links.welcome);
      await app.settings.set('user.setup', 'done');
      final signedIn = app
          .read(sessionProvider.notifier)
          .signIn(email: 'ayse@example.com', code: '123456');
      await tester.pumpAndSettle();
      await signedIn;
      expect(app.path, Links.home);
      expect(app.read(litMemberProvider), 'mehmet');
    });

    const known = '{"id":"user-ayse","email":"ayse@example.com"}';
    for (final (who, link, opens, below) in [
      ('somebody', 'fambrella://licence', Links.licence, Links.home),
      ('a newcomer', 'fambrella://licence', Links.licence, '/start/sound'),
      // A notification.
      ('somebody', '/sos/7?family=yilmaz', '/sos/7', Links.home),
      (
        'somebody asked for a new code',
        'https://www.fambrella.online/i/K7M4QX',
        '/i/K7M4QX',
        Links.home,
      ),
    ]) {
      testApp('leaves $who above $below: $link', me: null, (tester, app) async {
        if (who != 'somebody') await app.settings.set('user.setup', null);
        if (who.endsWith('code')) await app.settings.set('user.known', known);
        // The link is what starts the app.
        app.read(linkOpenerProvider).open(link);
        await app.open(
          tester,
          leadsTo: who.endsWith('code') ? Links.signIn : Links.welcome,
        );
        if (app.path == Links.welcome) {
          await tester.tap(find.text(app.l10n.authStart));
          await tester.pumpAndSettle();
        }
        await tester.enterText(find.byType(FbTextField), 'ayse@example.com');
        await tester.tap(find.text(app.l10n.authSendCode));
        await tester.pumpAndSettle();
        if (who != 'a newcomer') await app.settings.set('user.setup', 'done');
        await tester.enterText(find.byType(FbCodeField), '482913');
        await tester.pumpAndSettle();
        expect(app.path, opens);
        // As Android goes back. The router's own way would look at the page below again.
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(app.path, below, reason: 'nobody is left on the page before');
      });
    }

    testApp('with an invitation leaves nobody at the sign-in', me: null, (
      tester,
      app,
    ) async {
      await app.settings.set('user.setup', null);
      app
          .read(linkOpenerProvider)
          .open('https://www.fambrella.online/i/K7M4QX');
      await app.open(tester, leadsTo: Links.welcome);
      await tester.tap(find.text(app.l10n.authStart));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(FbTextField), 'ayse@example.com');
      await tester.tap(find.text(app.l10n.authSendCode));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(FbCodeField), '482913');
      await tester.pumpAndSettle();
      expect(app.read(keptInviteProvider), 'K7M4QX');
      final pages = app.router.routerDelegate.currentConfiguration.matches;
      expect([
        for (final page in pages) page.matchedLocation,
      ], everyElement(isNot(anyOf(Links.welcome, startsWith(Links.signIn)))));
    });

    testApp('to an SOS stays when the app has finished opening', (
      tester,
      app,
    ) async {
      await app.settings.set('user.memberships', null);
      app.setOnline(false);
      await app.open(tester, leadsTo: Links.opening);
      app.read(linkOpenerProvider).open('/sos/7');
      await tester.pumpAndSettle();
      expect(app.path, '/sos/7');
      app.setOnline(true);
      await app.wait(tester, app.read(sessionProvider.notifier).reload());
      await tester.pumpAndSettle();
      expect(app.read(stageProvider), AppStage.ready);
      expect(app.path, '/sos/7', reason: 'the help somebody waits for');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(app.path, Links.home);
    });

    testApp('that is tapped twice opens one page', (tester, app) async {
      await app.open(tester);
      app.read(linkOpenerProvider)
        ..open('fambrella://sharing')
        ..open('fambrella://sharing');
      await tester.pumpAndSettle();
      app.router.pop();
      await tester.pumpAndSettle();
      expect(app.path, Links.home);
    });
  });

  group('a link of another family', () {
    Future<void> openWithTwo(WidgetTester tester, TestApp app) async {
      final both = [
        membershipJson(),
        {
          ...membershipJson(),
          'family': {'id': 'other', 'name': 'Demir', 'plan': 'free'},
        },
      ];
      app.server.answer('GET /me', {'user': userJson(), 'memberships': both});
      await app.settings.set('user.memberships', jsonEncode(listToJson(both)));
      await app.open(tester);
      unawaited(app.router.push(Links.person('mehmet')));
      await tester.pumpAndSettle();
      expect(app.path, Links.person('mehmet'));
    }

    testApp('shows that family', (tester, app) async {
      await openWithTwo(tester, app);
      final mine = app.read(activeFamilyProvider);
      app.read(linkOpenerProvider).open('fambrella://sharing?family=other');
      await tester.pumpAndSettle();
      expect(app.read(activeFamilyProvider), 'other');
      // The server knows nothing of it here. Whoever waits for it has to hear that.
      ApiErrorCode? answer;
      try {
        await app.wait(tester, app.read(familyProvider.future));
      } on ApiError catch (e) {
        answer = e.code;
      }
      expect(answer, ApiErrorCode.notFound);
      expect(app.path, Links.sharing);
      app.router.pop();
      await tester.pumpAndSettle();
      expect(app.path, Links.home, reason: 'no page of the first family');

      app.read(linkOpenerProvider).open('fambrella://today?family=$mine');
      await tester.pumpAndSettle();
      expect(app.read(activeFamilyProvider), mine);
      expect(app.path, Links.today);
    });

    testApp('one is not in changes nothing', (tester, app) async {
      await openWithTwo(tester, app);
      final mine = app.read(activeFamilyProvider);
      app.read(linkOpenerProvider).open('fambrella://sharing?family=strangers');
      await tester.pumpAndSettle();
      expect(app.read(activeFamilyProvider), mine);
      expect(app.path, Links.sharing);
      app.router.pop();
      await tester.pumpAndSettle();
      expect(app.path, Links.person('mehmet'));
    });
  });

  testApp('the phone knows which page is open', (tester, app) async {
    String link(String path) => Links.of(path, family: familyId);
    await app.open(tester);
    await tester.pump();
    expect(app.phone.core.openLink, link(Links.home));
    app.router.go(Links.messages);
    await tester.pumpAndSettle();
    expect(app.phone.core.openLink, isNull, reason: 'not a link of a card');
    unawaited(app.router.push(Links.sharing));
    await tester.pumpAndSettle();
    expect(app.phone.core.openLink, link(Links.sharing));

    // Another app is in front, then this one again.
    app.read(appControllerProvider).hidden();
    await tester.pump();
    expect(app.phone.core.openLink, isNull);
    app.read(appControllerProvider).shown();
    await tester.pump();
    expect(app.phone.core.openLink, link(Links.sharing));

    app.router.pop();
    await tester.pumpAndSettle();
    app.router.go(Links.home);
    await tester.pumpAndSettle();
    expect(app.phone.core.openLink, link(Links.home));
  });

  test('SOS works while the server wants a new code', () {
    expect(gate(AppStage.signInAgain, Links.emergency), isNull);
    expect(gate(AppStage.signInAgain, Links.sos('1')), isNull);
    expect(gate(AppStage.signInAgain, Links.home), Links.signIn);
  });

  testApp('SOS works on the sign-in page', me: null, (tester, app) async {
    await app.open(tester, path: Links.welcome);
    app.router.go(Links.emergency);
    await tester.pumpAndSettle();
    expect(app.path, Links.emergency);
    expect(find.byType(FbTabBar), findsNothing);

    // Closing leads back to where this person has got to.
    await tester.tap(find.byTooltip(app.l10n.coreClose));
    await tester.pumpAndSettle();
    expect(app.path, Links.welcome);

    app.router.go(Links.emergency);
    await tester.pumpAndSettle();
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      const Duration(milliseconds: 2100),
    );
    await finger.up();
    await tester.pump(const Duration(seconds: 1));
    expect(app.phone.alert.calls, contains(startsWith('startSos')));
    expect(find.byType(FbHoldBar), findsOneWidget);
  });
}
