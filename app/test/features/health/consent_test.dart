import 'dart:async';

import 'package:fambrella/features/health/ui/consent_screen.dart';

import '../../support/app.dart';
import '../meds/meds_samples.dart';
import '../simple/simple_samples.dart';
import 'health_samples.dart';

void main() {
  Future<void> tap(WidgetTester tester, String words) async {
    await tester.tap(find.text(words));
    await tester.settle();
  }

  /// Somebody else has entered something, and the question comes from the notification.
  Future<CardServer> openAsked(
    WidgetTester tester,
    TestApp app, {
    String what = 'medicine',
  }) async {
    MedsServer(app, []);
    final server = CardServer(
      app,
      hasAgreed: false,
      card: {
        ...emptyCardJson(),
        'asked': askedJson(what: what),
      },
    );
    await app.open(tester, path: Links.healthConsent);
    await tester.settle();
    return server;
  }

  group('the question before the first line about oneself', () {
    testApp('a yes is kept, and one goes on where one was', (
      tester,
      app,
    ) async {
      final server = CardServer(app, hasAgreed: false, card: emptyCardJson());
      await app.open(tester, path: Links.health);
      await tester.settle();
      await tap(tester, app.l10n.healthAddBlood);
      expect(app.path, Links.healthConsent);
      expect(find.text(app.l10n.healthAskTitle), findsOneWidget);
      expect(find.text(app.l10n.healthAskWhy), findsOneWidget);
      expect(find.text(app.l10n.healthDisclaimer), findsOneWidget);
      expect(server.answers, isEmpty);

      await tap(tester, app.l10n.healthAgree);
      expect(server.answers, [true]);
      expect(app.server.called('PUT /me/consents/health').single.body, {
        'version': ConsentKind.health.version,
        'given': true,
      });
      expect(app.path, Links.health);
      expect(find.text(app.l10n.healthBlood), findsOneWidget);
    });

    testApp('"not now" keeps nothing and says nothing', (tester, app) async {
      final server = CardServer(app, hasAgreed: false, card: emptyCardJson());
      await app.open(tester, path: Links.health);
      await tester.settle();
      await tap(tester, app.l10n.healthAddBlood);
      await tap(tester, app.l10n.coreNotNow);
      expect(app.path, Links.health);
      expect(server.answers, isEmpty);
      expect(server.puts, isEmpty);
      expect(find.byType(FbSheet), findsNothing);
      expect(find.text(app.l10n.healthWaits(what: 'card')), findsNothing);
    });

    testApp('without internet it says so, and the yes can be said again', (
      tester,
      app,
    ) async {
      final server = CardServer(app, hasAgreed: false, card: emptyCardJson());
      await app.open(tester, path: Links.health);
      await tester.settle();
      await tap(tester, app.l10n.healthAddBlood);
      app.setOnline(false);
      await tap(tester, app.l10n.healthAgree);
      expect(app.path, Links.healthConsent);
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      expect(server.answers, isEmpty);

      app.setOnline(true);
      await tap(tester, app.l10n.healthAgree);
      expect(server.answers, [true]);
      expect(app.path, Links.health);
    });

    testApp('two quick taps are one answer', (tester, app) async {
      final server = CardServer(app, hasAgreed: false, card: emptyCardJson());
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      await tester.tap(find.text(app.l10n.healthAgree));
      await tester.pump();
      await tester.tap(find.byType(FbAnswers), warnIfMissed: false);
      await tester.settle();
      expect(server.answers, [true]);
      expect(app.path, Links.home);
    });
  });

  group('somebody else has entered something', () {
    testApp('it says who and what, and a yes leads to the medicines', (
      tester,
      app,
    ) async {
      final server = await openAsked(tester, app);
      expect(
        find.text(app.l10n.healthAskMedicine(name: 'Mehmet')),
        findsOneWidget,
      );
      expect(find.text(app.l10n.healthAskNobody), findsOneWidget);
      expect(find.byType(MemberAvatar), findsOneWidget);

      await tap(tester, app.l10n.healthAgree);
      expect(server.answers, [true]);
      expect(app.path, '/meds');
    });

    testApp('for the card the yes leads to the card', (tester, app) async {
      await openAsked(tester, app, what: 'card');
      expect(find.text(app.l10n.healthAskCard(name: 'Mehmet')), findsOneWidget);
      await tap(tester, app.l10n.healthAgree);
      expect(app.path, Links.health);
    });

    for (final (what, leadsTo) in [
      ('medicine', '/simple/meds'),
      ('card', '/simple/health'),
    ]) {
      testApp(
        'with the big buttons the yes for the $what leads to $leadsTo',
        me: 'nermin',
        (tester, app) async {
          bigButtons(app);
          MedsServer(app, []);
          final server = CardServer(
            app,
            me: 'nermin',
            hasAgreed: false,
            card: {
              ...emptyCardJson(),
              'asked': askedJson(what: what),
            },
          );
          await app.open(tester, path: Links.healthConsent);
          await tester.settle();
          // It takes no touch for a moment after it has appeared.
          await tester.settle();
          await tap(tester, app.l10n.healthAgree);
          expect(server.answers, [true]);
          expect(app.path, leadsTo);
          // Below it is the home with the tiles, once.
          while (app.router.canPop()) {
            app.router.pop();
            await tester.settle();
            expect(app.path, Links.simple);
          }
        },
      );
    }

    testApp(
      'with the big buttons nobody agrees to what they have not seen',
      (tester, app) async {
        bigButtons(app);
        MedsServer(app, []);
        final server = CardServer(
          app,
          me: 'nermin',
          hasAgreed: false,
          card: {...emptyCardJson(), 'asked': askedJson()},
        );
        await app.open(tester, path: Links.healthConsent);
        await tester.settle();
        final more = find.text(app.l10n.simpleMore);
        final yes = find.text(app.l10n.healthAgree);
        final last = find.text(app.l10n.healthDisclaimer);
        final page = tester.getSize(find.byType(ConsentScreen)).height;

        // The no is there the whole time.
        var pages = 0;
        while (more.evaluate().isNotEmpty) {
          expect(yes, findsNothing);
          expect(find.text(app.l10n.coreNotNow), findsOneWidget);
          expect(tester.getBottomLeft(last).dy, greaterThan(page / 2));
          expect(++pages, lessThan(10));
          await tester.tap(more);
          await tester.pump();
          // Until it has come to rest, one more touch would rush past the words.
          await tester.pump(FbMotion.turn);
          await tester.pump(const Duration(milliseconds: 20));
          if (more.evaluate().isNotEmpty) await tester.settle();
        }
        expect(pages, greaterThan(1));
        expect(yes, findsOneWidget);
        expect(
          tester.getBottomLeft(last).dy,
          lessThan(tester.getTopLeft(yes).dy),
        );

        // The second touch of a trembling finger, where "Devamı" stood a moment ago.
        await tester.tap(yes, warnIfMissed: false);
        await tester.settle();
        expect(server.answers, isEmpty);

        // It stays when the words are read again.
        await tester.drag(last, const Offset(0, 400));
        await tester.settle();
        expect(yes, findsOneWidget);
        await tester.tap(yes);
        await tester.settle();
        expect(server.answers, [true]);
      },
      me: 'nermin',
      look: Look.trHuge,
    );

    testApp('"not now" lets it wait', (tester, app) async {
      final server = await openAsked(tester, app);
      await tap(tester, app.l10n.coreNotNow);
      expect(app.path, Links.home);
      // What waits, because the button beside it deletes it.
      expect(find.text(app.l10n.healthWaits(what: 'medicine')), findsOneWidget);
      expect(server.answers, isEmpty);

      // The question stands on the page it is about.
      await tester.pumpAndSettle(const Duration(seconds: 10));
      unawaited(app.router.push('/meds'));
      await tester.settle();
      await tap(tester, app.l10n.healthAskMedicine(name: 'Mehmet'));
      expect(app.path, Links.healthConsent);
      await tap(tester, app.l10n.healthAgree);
      expect(app.path, '/meds');
      expect(find.byType(FbRow), findsNothing);
    });

    testApp('whoever does not want it at all has it deleted', (
      tester,
      app,
    ) async {
      final server = await openAsked(tester, app);
      await tap(tester, app.l10n.coreNotNow);
      await tap(tester, app.l10n.coreDelete);
      expect(find.text(app.l10n.healthRefuse), findsOneWidget);
      expect(
        find.text(app.l10n.healthRefuseMeans(name: 'Mehmet')),
        findsOneWidget,
      );
      expect(server.answers, isEmpty);
      await tap(tester, app.l10n.coreDelete);
      expect(server.answers, [false]);
      expect(find.byType(FbSheet), findsNothing);
    });

    testApp('nobody can answer before it is known what is asked', (
      tester,
      app,
    ) async {
      final server = CardServer(app, hasAgreed: false);
      final answer = Completer<Json>();
      app.server.on('GET ${server.path}', (_) => answer.future);
      await app.open(tester, path: Links.healthConsent);
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(app.l10n.healthAgree).hitTestable(), findsNothing);

      answer.complete({...emptyCardJson(), 'asked': askedJson()});
      await tester.settle();
      expect(
        find.text(app.l10n.healthAskMedicine(name: 'Mehmet')),
        findsOneWidget,
      );
      expect(find.text(app.l10n.healthAgree).hitTestable(), findsOneWidget);
    });

    testApp('a slow answer does not keep anybody waiting', (tester, app) async {
      final server = CardServer(app, hasAgreed: false);
      app.server.on('GET ${server.path}', (_) => Completer<Json>().future);
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      await tester.settle();
      expect(find.text(app.l10n.healthAskTitle), findsOneWidget);
      await tap(tester, app.l10n.healthAgree);
      expect(server.answers, [true]);
    });
  });

  group('later', () {
    testApp('the page tells since when, and takes it back', (
      tester,
      app,
    ) async {
      final server = CardServer(app);
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      expect(
        find.textContaining(app.l10n.healthAgreedOn(date: '1 Mart 2026')),
        findsOneWidget,
      );
      expect(find.byType(FbAnswers), findsNothing);

      await tap(tester, app.l10n.healthBack);
      expect(find.text(app.l10n.healthBackAsk), findsOneWidget);
      expect(find.text(app.l10n.healthBackMeans), findsOneWidget);
      expect(server.answers, isEmpty);
      await tap(tester, app.l10n.healthBackDo);
      expect(server.answers, [false]);
      expect(app.path, Links.home);
      expect(find.text(app.l10n.healthBackDone), findsOneWidget);
      expect(app.read(userProvider)!.agreesTo(ConsentKind.health), isFalse);
    });

    testApp('thinking twice deletes nothing', (tester, app) async {
      final server = CardServer(app);
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      await tap(tester, app.l10n.healthBack);
      await tap(tester, app.l10n.coreCancel);
      expect(server.answers, isEmpty);
      expect(app.path, Links.healthConsent);
    });

    testApp('without internet nothing is deleted, and it says so', (
      tester,
      app,
    ) async {
      final server = CardServer(app);
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      app.setOnline(false);
      await tap(tester, app.l10n.healthBack);
      await tap(tester, app.l10n.healthBackDo);
      expect(find.text(app.l10n.coreOfflineTitle), findsOneWidget);
      expect(server.answers, isEmpty);
      expect(find.byType(ConsentScreen), findsOneWidget);
    });

    testApp('an answer from another phone closes the question', (
      tester,
      app,
    ) async {
      final server = CardServer(app, hasAgreed: false);
      await app.open(tester, path: Links.healthConsent);
      await tester.settle();
      expect(find.byType(ConsentScreen), findsOneWidget);
      app.server.answer('GET /me', {
        'user': userJson(),
        'memberships': [membershipJson()],
      });
      await app.wait(tester, app.read(sessionProvider.notifier).reload());
      await tester.settle();
      expect(app.path, Links.home);
      expect(server.answers, isEmpty);
    });
  });
}
