import 'dart:convert';

import 'package:fambrella/features/settings/data/typed_word.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'settings_samples.dart';

void main() {
  test('the word counts in small letters and without its dots', () {
    for (final typed in ['SİL', 'sil', 'SIL', 'sıl', 'Sil', ' SİL ']) {
      expect(isTheWord(typed, 'SİL'), isTrue, reason: typed);
    }
    for (final typed in ['LÖSCHEN', 'löschen', 'loschen']) {
      expect(isTheWord(typed, 'LÖSCHEN'), isTrue, reason: typed);
    }
    expect(isTheWord('حذف', 'حذف'), isTrue);
    for (final typed in ['', ' ', 'S', 'SİLL', 'sill', 'evet']) {
      expect(isTheWord(typed, 'SİL'), isFalse, reason: typed);
    }
  });

  group('taking my data with me', () {
    const get = 'GET /me/export';

    testApp('hands one file to another app', (tester, app) async {
      final file = utf8.encode('{"user":{"displayName":"Ayşe"}}');
      app.server.on(get, (_) => file);
      await app.open(tester, path: '/settings/privacy');
      await tester.settle();
      await tester.tap(find.text('Verilerimi indir'));
      await tester.settle();
      final shared = app.sharing.shared.single;
      expect(shared.name, 'fambrella-2026-12-30.json');
      expect(shared.mimeType, 'application/json');
      expect(shared.bytes, file);
    });

    testApp('without internet it says so and can be tried again', (
      tester,
      app,
    ) async {
      app.server.on(get, (_) => utf8.encode('{}'));
      await app.open(tester, path: '/settings/privacy');
      await tester.settle();
      app.setOnline(false);
      await tester.tap(find.text('Verilerimi indir'));
      await tester.settle();
      expect(find.text('İnternet bağlantısı yok'), findsOneWidget);
      expect(app.sharing.shared, isEmpty);

      app.setOnline(true);
      await tester.pump(const Duration(seconds: 10));
      await tester.settle();
      await tester.tap(find.text('Verilerimi indir'));
      await tester.settle();
      expect(app.sharing.shared, hasLength(1));
    });
  });

  group('deleting the account', () {
    const call = 'DELETE /me';

    Finder button() => find.widgetWithText(FbButton, 'Hesabımı sil');

    Future<void> openPage(WidgetTester tester, TestApp app) async {
      await app.settings.set('user.sample', 'x');
      await app.open(tester, path: '/settings/privacy');
      await tester.settle();
      await tester.tap(find.text('Hesabımı sil'));
      await tester.settle();
      expect(app.path, '/settings/delete');
    }

    Future<void> type(WidgetTester tester, String word) async {
      await tester.enterText(find.byType(TextField), word);
      await tester.pump();
    }

    Future<void> delete(WidgetTester tester) async {
      await type(tester, 'sil');
      await tester.tap(button());
      await tester.settle();
    }

    void expectNothingLeft(TestApp app) {
      expect(app.path, Links.welcome);
      expect(app.read(sessionProvider), isA<SignedOut>());
      expect((app.read(sessionProvider) as SignedOut).before, isNull);
      expect(app.settings['user.sample'], isNull);
      expect(app.settings['user.memberships'], isNull);
      expect(app.phone.core.calls, contains('clear'));
    }

    testApp('the phone is refused before it knows that the account is gone', (
      tester,
      app,
    ) async {
      app.server
        ..answer('GET $familyPath', familyJson(who: ['ayse']))
        ..on(
          'POST /auth/refresh',
          (_) => throw const FakeError(401, 'unauthorized'),
        )
        ..on(call, (_) async {
          app.phone.core
            ..isEndedElsewhere = true
            ..emit(const SessionRevoked());
          await app.read(apiProvider).freshToken(force: true);
          return null;
        });
      await openPage(tester, app);
      await delete(tester);
      expectNothingLeft(app);
      expect(app.read(sessionProvider), isA<SignedOut>());
      expect((app.read(sessionProvider) as SignedOut).wasRemoved, isFalse);
      expect(find.text(app.l10n.settingsDeleted), findsOne);
    });

    testApp('whoever has to sign in again first still has the account', (
      tester,
      app,
    ) async {
      app.server
        ..answer('GET $familyPath', familyJson(who: ['ayse']))
        ..on(
          'POST /auth/refresh',
          (_) => throw const FakeError(401, 'unauthorized'),
        )
        ..on(call, (_) => throw const FakeError(401, 'unauthorized'));
      await openPage(tester, app);
      await delete(tester);
      expect(app.path, Links.signIn);
      expect((app.read(sessionProvider) as SignedOut).before, isNotNull);
      expect(app.settings['user.sample'], 'x');
      expect(app.phone.core.calls, isNot(contains('clear')));
      expect(find.text(app.l10n.settingsDeleted), findsNothing);
    });

    testApp('without others: the word, one tap, the welcome page', (
      tester,
      app,
    ) async {
      app.server
        ..answer('GET $familyPath', familyJson(who: ['ayse']))
        ..answer(call, null);
      await openPage(tester, app);
      expect(find.text('Ailen SOS’unu artık alamaz'), findsOneWidget);
      expect(
        find.text('İlaçların ve sağlık kartın silinir'),
        FbBuild.health ? findsOneWidget : findsNothing,
      );
      await delete(tester);
      expect(app.server.called(call).single.body, {'confirm': true});
      expectNothingLeft(app);
      expect(find.text('Hesabın silindi'), findsOneWidget);
    });

    testApp('with a wrong word nothing can be deleted', (tester, app) async {
      app.server.answer(call, null);
      await openPage(tester, app);
      for (final word in ['', 'evet', 'SİLL']) {
        await type(tester, word);
        expect(tester.widget<FbButton>(button()).onPressed, isNull);
      }
      await tester.tap(button());
      await tester.settle();
      expect(app.server.called(call), isEmpty);
      expect(app.read(sessionProvider), isA<SignedIn>());
    });

    /// The server lets the account go once the family has somebody else.
    void needsNewOwner(TestApp app) {
      var isFirst = true;
      app.server.on(call, (_) {
        if (!isFirst) return null;
        isFirst = false;
        throw const FakeError(
          409,
          'conflict',
          details: {
            'families': [
              {'id': familyId, 'name': familyName},
            ],
          },
        );
      });
      app.server.answer('POST $familyPath/owner', familyJson());
    }

    testApp('others need a new owner first, then it goes on by itself', (
      tester,
      app,
    ) async {
      needsNewOwner(app);
      await openPage(tester, app);
      await delete(tester);
      expect(app.path, Links.handover(familyId));
      await tester.tap(find.text('Aileyi devret'));
      await tester.settle();
      expect(app.server.called(call), hasLength(2));
      expectNothingLeft(app);
    });

    testApp('whoever keeps the family keeps the account', (tester, app) async {
      needsNewOwner(app);
      await openPage(tester, app);
      await delete(tester);
      await tester.binding.handlePopRoute();
      await tester.settle();
      expect(app.path, '/settings/delete');
      expect(app.server.called(call), hasLength(1));
      expect(app.read(sessionProvider), isA<SignedIn>());
      // And may still change their mind.
      expect(tester.widget<FbButton>(button()).onPressed, isNotNull);
    });

    testApp('without internet it says so, and nothing is sent later', (
      tester,
      app,
    ) async {
      app.server.answer(call, null);
      await openPage(tester, app);
      app.setOnline(false);
      await delete(tester);
      expect(find.textContaining('silinmemiş olabilir'), findsOneWidget);
      expect(app.read(outboxProvider).items, isEmpty);
      app.setOnline(true);
      await tester.settle();
      expect(app.server.called(call), isEmpty);
      expect(app.read(sessionProvider), isA<SignedIn>());
    });

    testApp('an answer that got lost: the second try ends it here too', (
      tester,
      app,
    ) async {
      app.server.on(call, (_) => throw const LostAnswer());
      await openPage(tester, app);
      await delete(tester);
      expect(find.textContaining('silinmemiş olabilir'), findsOneWidget);
      expect(app.read(sessionProvider), isA<SignedIn>());

      // The account is gone, so its sign-in is worth nothing any more.
      const refused = FakeError(401, 'unauthorized');
      app.server
        ..on(call, (_) => throw refused)
        ..on('POST /auth/refresh', (_) => throw refused);
      await tester.tap(button());
      await tester.settle();
      expectNothingLeft(app);
    });

    testApp('a no of the server is said in its words', (tester, app) async {
      app.server.on(
        call,
        (_) =>
            throw const FakeError(500, 'internal', message: 'Bir sorun var.'),
      );
      await openPage(tester, app);
      await delete(tester);
      expect(app.path, '/settings/delete');
      expect(app.read(sessionProvider), isA<SignedIn>());
      expect(tester.widget<FbButton>(button()).onPressed, isNotNull);
    });

    Finder subscription() => find.textContaining('Google Play’den ayrıca');

    testApp('whoever pays cancels at Google Play', (tester, app) async {
      final opened = <Uri>[];
      app.replace.add(
        openOutsideProvider.overrideWithValue((uri) async {
          opened.add(uri);
          return true;
        }),
      );
      setLicence(app, paidLicenceJson());
      await openPage(tester, app);
      expect(subscription(), findsOneWidget);
      await tester.tapOnText(find.textRange.ofSubstring('iptal et'));
      expect(opened.single.host, 'play.google.com');
      expect(opened.single.queryParameters['package'], 'online.fambrella.app');
      expect(opened.single.queryParameters['sku'], 'fambrella_yearly');
    });

    testApp('nobody reads about a subscription who has none', (
      tester,
      app,
    ) async {
      await openPage(tester, app);
      expect(subscription(), findsNothing);
    });

    testApp('nor about one that is cancelled already', (tester, app) async {
      setLicence(app, paidLicenceJson(renews: false));
      await openPage(tester, app);
      expect(subscription(), findsNothing);
    });

    testApp('without a family there is less to lose', (tester, app) async {
      withoutFamily(app);
      app.server.answer(call, null);
      await app.open(tester, path: '/settings/delete');
      await tester.settle();
      expect(find.byType(FbPoints), findsNothing);
      await delete(tester);
      expect(app.path, Links.welcome);
    });
  });
}
