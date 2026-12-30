import 'dart:async';

import 'package:fambrella/app/app_controller.dart';
import 'package:fambrella/app/link_opener.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';

import '../features/health/health_samples.dart';
import '../features/simple/simple_samples.dart';
import '../features/sos/sos_samples.dart';
import '../support/app.dart';

/// The way to one's own help is free, whatever else happens in the family.
void main() {
  final question = checkinJson(to: 'nermin');
  final asking = Links.checkin('question');

  /// All that can come at the same moment: Zeynep needs help, and Ayşe asks Nermin how
  /// she is.
  void everythingComes(TestApp app) {
    app.knowsOf([sosJson()]);
    app.server
      ..checkins([question])
      ..emit('sos.changed', {'id': 'sos-zeynep', 'memberId': 'zeynep'})
      ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
  }

  group('a finger that holds the button stays on it', () {
    final buttons = <String, (String, bool, bool, Finder Function(TestApp))>{
      'in the middle of the tabs': (
        Links.home,
        false,
        false,
        (_) => find.byType(FbSosTab),
      ),
      'on the page for emergencies': (
        Links.emergency,
        false,
        false,
        (_) => find.byType(FbHoldButton).last,
      ),
      'on the page for emergencies, with the big buttons': (
        Links.emergency,
        true,
        false,
        (_) => find.byType(FbHoldButton),
      ),
      'on the last of the big buttons': (
        Links.simple,
        true,
        false,
        (app) => find.text(app.l10n.simpleHelp),
      ),
      'when the licence has ended, with the big buttons': (
        Links.licence,
        true,
        true,
        (app) => find.text(app.l10n.simpleHelp),
      ),
    };
    for (final MapEntry(key: where, value: (path, isBig, isClosed, button))
        in buttons.entries) {
      testApp(where, me: 'nermin', (tester, app) async {
        if (isBig) bigButtons(app);
        if (isClosed) app.losesLicence();
        await app.open(tester, path: path);
        await tester.settle();

        final finger = await tester.startGesture(tester.getCenter(button(app)));
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        everythingComes(app);
        await tester.settle();
        expect(app.read(othersInDangerProvider), hasLength(1));
        expect(app.path, path, reason: 'nothing opens under the finger');
        await tester.pump(const Duration(milliseconds: 300));
        expect(app.phone.alert.calls, ['startSos sos']);
        await finger.up();
        await tester.settle();

        // The own one is in front.
        final own = path == Links.emergency ? path : Links.sos('sos-1');
        expect(app.path, own);
        expect(find.text(app.l10n.sosRunning), findsOneWidget);
      });
    }
  });

  group('with the big buttons "Nasılsın?" waits', () {
    for (final (page, leave) in [
      (Links.emergency, true),
      (Links.silentSos, false),
      (Links.sosPractice, false),
      ('/sos/sos-1', false),
    ]) {
      testApp('as long as $page is open', me: 'nermin', (tester, app) async {
        bigButtons(app);
        if (page.startsWith('/sos/')) app.runsSos();
        await app.open(tester, path: Links.simple);
        if (leave) {
          app.router.go(page);
        } else {
          unawaited(app.router.push(page));
        }
        await tester.settle();
        app.server
          ..checkins([question])
          ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
        await tester.settle();
        await tester.pump(const Duration(seconds: 5));
        expect(app.path, page);

        leave ? app.router.go(Links.simple) : app.router.pop();
        await tester.settle();
        expect(app.path, asking);
      });
    }

    testApp('while somebody is asked whether they need help', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await app.open(tester, path: Links.simple);
      await tester.settle();
      await tester.tap(find.text(app.l10n.simpleHelp));
      await tester.settle();
      app.server
        ..checkins([question])
        ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
      await tester.settle();
      expect(find.text(app.l10n.simpleHelpAsk).hitTestable(), findsOneWidget);

      await tester.tap(find.text(app.l10n.coreCancel));
      await tester.settle();
      expect(app.path, asking);
    });

    testApp('and is gone when it was answered meanwhile', me: 'nermin', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await app.open(tester, path: Links.simple);
      app.router.go(Links.emergency);
      await tester.settle();
      app.server
        ..checkins([question])
        ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
      await tester.settle();
      app.server
        ..checkins(const [])
        ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
      await tester.settle();
      app.router.go(Links.simple);
      await tester.settle();
      expect(app.path, Links.simple);
    });
  });

  group('the phone opens no card of somebody else', () {
    bool? isKeptAway(TestApp app) => app.phone.alert.isHelpInFront;

    testApp('above the page with the button', (tester, app) async {
      await app.open(tester);
      await tester.settle();
      // Said also without a change: an app that is gone may have said something else.
      expect(isKeptAway(app), isFalse);
      app.router.go(Links.emergency);
      await tester.settle();
      expect(isKeptAway(app), isTrue);
      unawaited(app.router.push(Links.silentSos));
      await tester.settle();
      expect(isKeptAway(app), isTrue);
      app.router.pop();
      app.router.go(Links.home);
      await tester.settle();
      expect(isKeptAway(app), isFalse);
    });

    testApp('and a page that nobody sees keeps nothing away', (
      tester,
      app,
    ) async {
      await app.open(tester);
      app.router.go(Links.emergency);
      await tester.settle();
      app.read(appControllerProvider).hidden();
      await tester.settle();
      expect(isKeptAway(app), isFalse);
      app.read(appControllerProvider).shown();
      await tester.settle();
      expect(isKeptAway(app), isTrue);
    });

    testApp('under a finger that holds the button, wherever it is', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await tester.settle();
      for (final (page, button) in [
        (Links.home, find.byType(FbSosTab)),
        (Links.sosPractice, find.byType(FbHoldButton)),
      ]) {
        app.router.go(page);
        await tester.settle();
        // Whoever only practises should see a real alarm at once.
        expect(isKeptAway(app), isFalse, reason: page);
        final finger = await tester.startGesture(tester.getCenter(button));
        await tester.pump(const Duration(milliseconds: 600));
        expect(isKeptAway(app), isTrue, reason: page);
        await finger.up();
        await tester.settle();
      }
      expect(isKeptAway(app), isFalse);
      expect(app.phone.alert.calls, isEmpty);
    });

    testApp('with the big buttons, while somebody is asked about help', (
      tester,
      app,
    ) async {
      bigButtons(app);
      await app.open(tester, path: Links.simple);
      await tester.settle();
      expect(isKeptAway(app), isFalse);
      await tester.tap(find.text(app.l10n.simpleHelp));
      await tester.settle();
      expect(isKeptAway(app), isTrue);
      await tester.tap(find.text(app.l10n.coreCancel));
      await tester.settle();
      expect(isKeptAway(app), isFalse);
      app.router.go(Links.emergency);
      await tester.settle();
      expect(isKeptAway(app), isTrue);
    }, me: 'nermin');

    testApp('but of an SOS that runs it knows by itself, unless it is silent', (
      tester,
      app,
    ) async {
      await app.open(tester);
      app.router.go(Links.emergency);
      app.runsSos();
      await tester.settle();
      expect(isKeptAway(app), isFalse);
      app.runsSos(kind: SosKind.silent);
      await tester.settle();
      expect(isKeptAway(app), isTrue);
      app.phone.alert.setSos(null);
      await tester.settle();
      expect(isKeptAway(app), isTrue);
    });
  });

  group('the light for somebody else waits while the own SOS is in front', () {
    for (final (kind, pages) in [
      (SosKind.sos, [Links.sos('sos-1'), Links.emergency]),
      (SosKind.silent, [Links.silentSos, '${Links.sos('sos-1')}/end']),
    ]) {
      testApp('${kind.name}, and is there again beside it', (
        tester,
        app,
      ) async {
        await app.open(tester);
        app
          ..runsSos(kind: kind)
          ..knowsOf([sosJson()]);
        app.server.emit('sos.changed', {'id': 'sos-zeynep'});
        await tester.settle();
        expect(find.byType(FbEmergencyEdge), findsOneWidget);
        for (final page in pages) {
          app.router.go(page);
          await tester.settle();
          expect(app.path, page);
          expect(find.byType(FbEmergencyEdge), findsNothing, reason: page);
          app.router.go(Links.home);
          await tester.settle();
          expect(find.byType(FbEmergencyEdge), findsOneWidget);
        }
        // Whoever looks at the one of the other person still sees it lit until they have
        // seen it, and an own one that is over keeps nothing back.
        app.router.go(Links.emergency);
        await tester.settle();
        app.phone.alert.setSos(null);
        await tester.settle();
        expect(find.byType(FbEmergencyEdge), findsOneWidget);
      });
    }
  });

  testApp('an answer from another phone closes no page of an emergency', (
    tester,
    app,
  ) async {
    CardServer(app, hasAgreed: false);
    app.runsSos();
    await app.open(tester, path: Links.healthConsent);
    await tester.settle();
    unawaited(app.router.push(Links.sos('sos-1')));
    await tester.settle();
    app.server.answer('GET /me', {
      'user': userJson(),
      'memberships': [membershipJson()],
    });
    await app.wait(tester, app.read(sessionProvider.notifier).reload());
    await tester.settle();
    expect(app.path, Links.sos('sos-1'));

    await tester.binding.handlePopRoute();
    await tester.settle();
    expect(app.path, Links.home);
  });

  testApp('a link that had to wait never covers the own SOS', (
    tester,
    app,
  ) async {
    await app.settings.set('user.memberships', null);
    app.setOnline(false);
    await app.open(tester, leadsTo: Links.opening);
    app.read(linkOpenerProvider).open('fambrella://sharing');
    app.runsSos();
    unawaited(app.router.push(Links.sos('sos-1')));
    await tester.settle();
    app.setOnline(true);
    await app.wait(tester, app.read(sessionProvider.notifier).reload());
    await tester.settle();
    expect(app.read(stageProvider), AppStage.ready);
    expect(app.path, Links.sos('sos-1'));

    await tester.binding.handlePopRoute();
    await tester.settle();
    expect(app.path, Links.sharing);
  });
}
