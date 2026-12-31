import 'package:fambrella/domain/session/session_store.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../support/app.dart';

/// Everything that is known about the person on this phone, besides the sign-in.
Future<void> leaveTraces(TestApp app) =>
    app.settings.set('user.somethingPersonal', 'yes');

const removed = 'Bu telefondaki oturum başka bir cihazdan kapatıldı';

bool hasTraces(TestApp app) => app.settings['user.somethingPersonal'] != null;

extension on TestApp {
  SessionController get session => read(sessionProvider.notifier);
  List<String> get native => phone.core.calls;

  /// The access has run out, and the screens ask for a new one.
  Future<String?> renew(WidgetTester tester) =>
      wait(tester, read(apiProvider).freshToken(force: true));

  /// The same, when no answer can say whether the sign-in is still good.
  Future<bool> renewIsOffline(WidgetTester tester) async {
    try {
      await renew(tester);
      return false;
    } on ApiError catch (e) {
      return e.isOffline;
    }
  }

  void refuseSession() => server.on(
    'POST /auth/refresh',
    (_) => throw const FakeError(401, 'unauthorized'),
  );
}

void main() {
  group('consents', () {
    testApp('signing in accepts the terms of the welcome page', me: null, (
      tester,
      app,
    ) async {
      await app.open(tester, path: Links.welcome);
      await app.wait(
        tester,
        app.session.signIn(email: ' ayse@example.com ', code: '482913'),
      );
      await tester.pumpAndSettle();

      final body = app.server.called('POST /auth/verify').single.body! as Json;
      expect(body['email'], 'ayse@example.com');
      expect(body['code'], '482913');
      expect(body['terms'], ConsentKind.terms.version);
    });

    testApp('what somebody agreed to is known without internet', (
      tester,
      app,
    ) async {
      final user = app.read(userProvider)!;
      expect(user.agreesTo(ConsentKind.health), isTrue);
      expect(
        User.fromJson(user.toJson()).consents[ConsentKind.health]!.at,
        DateTime.utc(2026, 3, 1, 9, 5),
      );
      expect(
        User.fromJson({...userJson(), 'consents': null}).consents,
        isEmpty,
      );
    });

    testApp('a no to health data reaches the server and the screens', (
      tester,
      app,
    ) async {
      app.server.on('PUT /me/consents/health', (request) {
        final user = userJson();
        user['consents'] = {
          'terms': (user['consents'] as Json)['terms'],
          'health': null,
        };
        final now = meJson(user: user);
        app.server.answer('GET /me', now);
        return now;
      });
      await app.open(tester);
      await app.wait(
        tester,
        app.session.answerConsent(ConsentKind.health, given: false),
      );

      expect(app.server.called('PUT /me/consents/health').single.body, {
        'version': ConsentKind.health.version,
        'given': false,
      });
      expect(app.read(userProvider)!.agreesTo(ConsentKind.health), isFalse);
      expect(app.read(userProvider)!.agreesTo(ConsentKind.terms), isTrue);
    });
  });

  group('the app signs nobody out by itself', () {
    testApp('no other answer than the no of our server ends anything', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      for (final (status, code) in [
        (400, 'invalid_request'),
        (403, 'forbidden'),
        (404, 'not_found'),
        (429, 'rate_limited'),
        (500, 'internal'),
        (503, 'mail_unavailable'),
      ]) {
        app.server.on(
          'POST /auth/refresh',
          (_) => throw FakeError(status, code),
        );
        expect(await app.renewIsOffline(tester), isTrue, reason: '$status');
      }
      app.setOnline(false);
      expect(await app.renewIsOffline(tester), isTrue);
      app.setOnline(true);

      app.server.answer('POST /auth/refresh', renewedJson());
      expect(await app.renew(tester), 'access');
      expect(app.read(sessionProvider), isA<SignedIn>());
      expect(app.path, Links.home);
      expect(app.native, isNot(contains('clear')));
      expect(hasTraces(app), isTrue);
    });

    testApp('when the server says no, only the screens end', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      app.refuseSession();
      expect(await app.renew(tester), isNull);
      await tester.pumpAndSettle();

      expect(app.path, Links.signIn);
      expect(app.native, isNot(contains('clear')));
      expect(app.phone.core.session!.deviceToken, 'device-token');
      expect(hasTraces(app), isTrue);

      // The same person signs in again and finds everything in its place.
      app.server.answer('POST /auth/refresh', renewedJson());
      await app.wait(
        tester,
        app.session.signIn(email: 'ayse@example.com', code: '482913'),
      );
      await tester.pumpAndSettle();
      expect(app.path, Links.home);
      expect(hasTraces(app), isTrue);
      expect(app.native, isNot(contains('clear')));
    });

    testApp('it still asks for the code after a restart', me: null, (
      tester,
      app,
    ) async {
      await app.settings.set(
        'user.known',
        '{"id":"user-ayse","email":"ayse@example.com"}',
      );
      await app.open(tester, path: Links.signIn);
      expect(app.read(stageProvider), AppStage.signInAgain);
    });

    testApp('they can still call for help', (tester, app) async {
      await app.open(tester);
      app.refuseSession();
      await app.renew(tester);
      await tester.pumpAndSettle();
      app.router.go(Links.emergency);
      await tester.pumpAndSettle();
      expect(app.path, Links.emergency);
      app.router.go(Links.home);
      await tester.pumpAndSettle();
      expect(app.path, Links.signIn);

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

    testApp('signed out from another phone, nothing stays here', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      app.phone.core
        ..isEndedElsewhere = true
        ..emit(const SessionRevoked());
      await tester.pumpAndSettle();

      expect(app.path, Links.welcome);
      expect(find.text(removed), findsOne);
      expect(hasTraces(app), isFalse);
      // The native side has cleared itself already.
      expect(app.native, isNot(contains('clear')));
    });

    testApp('the same when only the refused sign-in tells the app', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      app
        ..phone.core.isEndedElsewhere = true
        ..refuseSession();
      expect(await app.renew(tester), isNull);
      await tester.pumpAndSettle();
      expect(find.text(removed), findsOne);
      expect(hasTraces(app), isFalse);
    });

    testApp('and at the next start', me: null, (tester, app) async {
      await leaveTraces(app);
      app.phone.core.isEndedElsewhere = true;
      await app.open(tester, path: Links.welcome);
      await tester.pumpAndSettle();
      expect(find.text(removed), findsOne);
      expect(hasTraces(app), isFalse);
    });

    testApp('an old no does not end a new sign-in', (tester, app) async {
      await app.open(tester);
      app.phone.core.emit(const SessionRevoked());
      await tester.pumpAndSettle();
      expect(app.read(sessionProvider), isA<SignedIn>());
      expect(app.path, Links.home);
    });
  });

  group('signing out', () {
    testApp('on this phone stops the native side and forgets', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      await app.wait(tester, app.session.signOut());
      await tester.pumpAndSettle();

      expect(app.server.called('POST /auth/logout'), hasLength(1));
      expect(app.native, contains('clear'));
      expect(app.phone.core.session, isNull);
      expect(hasTraces(app), isFalse);
      expect(app.path, Links.welcome);
    });

    testApp('is no sign-out from elsewhere and asks for no new code', (
      tester,
      app,
    ) async {
      await app.open(tester);
      await leaveTraces(app);
      // The server refuses the phone before its answer is here, and again later.
      Future<void> refused() async {
        app
          ..refuseSession()
          ..phone.core.isEndedElsewhere = true
          ..phone.core.emit(const SessionRevoked());
        await app.read(apiProvider).freshToken(force: true);
      }

      app.phone.core.whileClearing = refused;
      app.server.on('POST /auth/logout', (_) async {
        await refused();
        return null;
      });
      final paths = <String>{};
      app.router.routerDelegate.addListener(() {
        paths.add(app.path);
      });
      await app.wait(tester, app.session.signOut());
      await tester.pumpAndSettle();

      expect(app.server.called('POST /auth/refresh'), hasLength(2));
      expect(paths, {Links.welcome});
      expect(find.text(removed), findsNothing);
      expect((app.read(sessionProvider) as SignedOut).before, isNull);
      expect(hasTraces(app), isFalse);
    });

    testApp('instead of signing in again leads to the welcome page', (
      tester,
      app,
    ) async {
      await app.open(tester);
      app.refuseSession();
      await app.renew(tester);
      await tester.pumpAndSettle();
      expect(app.path, Links.signIn);
      expect(find.text('ayse@example.com'), findsOne);

      await tester.tap(
        find.text('Bu telefondan çıkış yap', findRichText: true),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text(app.l10n.coreSignOut).last);
      await tester.pumpAndSettle();
      expect(app.path, Links.welcome);
      expect((app.read(sessionProvider) as SignedOut).before, isNull);
    });

    testApp('works without internet', (tester, app) async {
      await app.open(tester);
      app.setOnline(false);
      await app.wait(tester, app.session.signOut());
      await tester.pumpAndSettle();
      expect(app.native, contains('clear'));
      expect(app.path, Links.welcome);
    });

    testApp('somebody else takes over the phone', (tester, app) async {
      await app.open(tester);
      await leaveTraces(app);
      app.refuseSession();
      await app.renew(tester);
      app.server
        ..answer('POST /auth/verify', sessionJson(me: 'mehmet'))
        ..answer('GET /me', {
          'silentSosFrom': null,
          'user': userJson(id: 'mehmet'),
          'memberships': <Json>[],
          'licence': licenceJson(),
        });
      await app.wait(
        tester,
        app.session.signIn(email: 'mehmet@example.com', code: '482913'),
      );
      expect(
        app.native,
        containsAllInOrder(['configure', 'clear', 'configure']),
      );
      expect(hasTraces(app), isFalse);
      expect(app.read(userProvider)!.id, 'user-mehmet');
      await tester.pumpAndSettle();
    });
  });

  group('the keystore of the phone', () {
    final saved = SavedSession.fromJson(sessionJson());

    test('may fail for a moment without signing anybody out', () async {
      final storage = _Keystore(failures: 0);
      final store = SecureSessionStore(storage);
      await store.write(saved);
      storage.failuresLeft = 2;
      expect((await store.read())!.refreshToken, 'refresh');
      expect(storage.mayDelete, everyElement(isFalse));
    });

    test('may be broken: the old sign-in stays for the next start', () async {
      final storage = _Keystore(failures: 0);
      final store = SecureSessionStore(storage);
      await store.write(saved);
      storage.failuresLeft = 99;
      expect(await store.read(), isNull);
      storage.failuresLeft = 0;
      expect((await store.read())!.refreshToken, 'refresh');
    });

    test(
      'may have lost its key: a new sign-in replaces what is there',
      () async {
        final storage = _Keystore(failures: 1);
        await SecureSessionStore(storage).write(saved);
        expect(storage.mayDelete, [false, true]);
        expect(storage.text, isNotNull);
      },
    );
  });
}

/// Fails as often as told, like the keystores of some phones after a restart.
class _Keystore implements FlutterSecureStorage {
  _Keystore({required int failures}) : failuresLeft = failures;

  int failuresLeft;
  String? text;

  /// For every call: whether the storage might delete everything on an error.
  final mayDelete = <bool>[];

  void _open(AndroidOptions? options) {
    mayDelete.add(
      (options ?? AndroidOptions.defaultOptions).toMap()['resetOnError'] ==
          'true',
    );
    if (failuresLeft-- > 0) throw PlatformException(code: 'keystore');
  }

  @override
  dynamic noSuchMethod(Invocation call) {
    final options = call.namedArguments[#aOptions] as AndroidOptions?;
    switch (call.memberName) {
      case #read:
        return Future<String?>.sync(() {
          _open(options);
          return text;
        });
      case #write:
        return Future<void>.sync(() {
          _open(options);
          text = call.namedArguments[#value] as String?;
        });
      default:
        return super.noSuchMethod(call);
    }
  }
}
