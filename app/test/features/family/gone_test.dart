import 'dart:async';
import 'dart:convert';

import 'package:clock/clock.dart';
import 'package:fambrella/app/link_opener.dart';
import 'package:fambrella/core/api/cache_store.dart';

import '../../domain/chat/chat_samples.dart';

/// What somebody sees in the minute after a family is over for them, and what of it stays
/// on their phone.
void main() {
  const parents = 'parents';
  final second = {
    'family': {'id': parents, 'name': 'Annemler'},
    'memberId': 'zeynep',
    'role': 'adult',
  };

  /// What `GET /me` says about the families.
  void isIn(TestApp app, List<Json> memberships) =>
      app.server.answer('GET /me', {
        'silentSosFrom': null,
        'user': userJson(id: 'zeynep'),
        'memberships': memberships,
        'licence': licenceJson(),
      });

  Future<void> isInTwo(TestApp app) async {
    final both = [membershipJson(me: 'zeynep'), second];
    isIn(app, both);
    app.server.answer('GET /families/$parents', {
      ...familyJson(me: 'zeynep', who: ['zeynep', 'nermin', 'kemal']),
      'family': {'id': parents, 'name': 'Annemler'},
    });
    await app.settings.set('user.memberships', jsonEncode(listToJson(both)));
  }

  /// The server ends it: every call is a 404 from that moment, and the live connection
  /// says once more that the family has changed.
  Future<void> isRemoved(
    WidgetTester tester,
    TestApp app, {
    List<Json> left = const [],
  }) async {
    app.server.forget(familyPath);
    isIn(app, left);
    app.server.emit('family.changed');
    await tester.settle();
    await tester.settle();
  }

  /// The addresses of the family whose answers are still on the phone.
  Future<List<String>> kept(TestApp app) async => [
    for (final path in [
      '',
      '/locations',
      '/shares',
      '/places',
      '/conversations',
    ])
      if (await app.read(cacheStoreProvider).read('$familyPath$path') != null)
        path,
  ];

  testApp(
    'whoever is removed with the app open stands before the question which '
    'family it shall be, and nothing of the old one is left',
    me: 'zeynep',
    (tester, app) async {
      teachChat(app);
      await app.open(tester);
      await tester.settle();
      app.router.go(Links.messages);
      await tester.settle();
      expect(await kept(app), contains('/conversations'));

      // Something was still on its way to them.
      app.server.on('PUT $familyPath/mood', (_) => throw const LostAnswer());
      await app
          .read(outboxProvider)
          .add(
            queue: 'mood',
            method: 'PUT',
            path: '$familyPath/mood',
            body: const {'day': '2026-12-30', 'level': 4},
          );
      // Somebody there is in danger, and that they are coming has to arrive all the same.
      app.server.on(
        'POST $familyPath/sos/1/respond',
        (_) => throw const LostAnswer(),
      );
      await app
          .read(outboxProvider)
          .add(
            queue: 'sos/1',
            method: 'POST',
            path: '$familyPath/sos/1/respond',
            body: const {'state': 'coming'},
          );
      await isRemoved(tester, app);

      expect(app.path, '/start/family');
      expect(find.text(app.l10n.onboardingCreate), findsOne);
      for (final name in ['Nermin', 'Ayşe', familyName]) {
        expect(find.textContaining(name), findsNothing);
      }
      expect(await kept(app), isEmpty);
      expect(app.read(outboxProvider).items.map((item) => item.queue), [
        'sos/1',
      ]);
      expect(
        app.phone.core.calls,
        isNot(contains('clear')),
        reason: 'the phone stays signed in, and its SOS goes on working',
      );
    },
  );

  testApp(
    'whoever was removed with the app closed sees nobody of them after '
    'opening it',
    me: 'zeynep',
    (tester, app) async {
      await app
          .read(cacheStoreProvider)
          .write(familyPath, familyJson(me: 'zeynep'), clock.now());
      app.server.forget(familyPath);
      isIn(app, const []);
      await app.open(tester, leadsTo: '/start/family');
      expect(find.textContaining('Nermin'), findsNothing);
      expect(await kept(app), isEmpty);
    },
  );

  testApp(
    'whoever is in two families is at home in the other one',
    me: 'zeynep',
    (tester, app) async {
      await isInTwo(app);
      await app.open(tester);
      await tester.settle();
      // A page about somebody lies open.
      unawaited(app.router.push(Links.person('ayse')));
      await tester.settle();
      expect(find.text('Ayşe'), findsWidgets);
      final waits = await app
          .read(outboxProvider)
          .add(
            queue: 'mood',
            method: 'PUT',
            path: '/families/$parents/mood',
            body: const {'day': '2026-12-30', 'level': 4},
            lasts: const Duration(days: 1),
          );

      await isRemoved(tester, app, left: [second]);
      expect(app.path, Links.home);
      expect(app.router.canPop(), isFalse, reason: 'no page of the old one');
      expect(app.read(familyIdProvider), parents);
      expect(find.textContaining('Ayşe'), findsNothing);
      expect(find.textContaining('Nermin'), findsWidgets);
      expect(await kept(app), isEmpty);
      expect(
        app.server.called('PUT /families/$parents/mood').map((r) => r.body),
        isNotEmpty,
        reason: 'what goes to the other family is not lost (${waits.id})',
      );
    },
  );

  testApp(
    'an SOS on the screen stays, also when the family is over',
    me: 'zeynep',
    (tester, app) async {
      await isInTwo(app);
      await app.open(tester);
      await tester.settle();
      unawaited(app.router.push(Links.emergency));
      await tester.settle();
      await isRemoved(tester, app, left: [second]);
      expect(app.path, Links.emergency);
      expect(app.read(familyIdProvider), parents);
    },
  );

  testApp(
    'a card of the old family opens nothing in the next one',
    me: 'zeynep',
    (tester, app) async {
      await app.open(tester);
      await tester.settle();
      await isRemoved(tester, app);
      app
          .read(linkOpenerProvider)
          .open(Links.of(Links.sharing, family: familyId));
      await tester.settle();
      expect(app.path, '/start/family');

      app.server.answer('GET /families/$parents', {
        ...familyJson(me: 'zeynep', who: ['zeynep', 'nermin']),
        'family': {'id': parents, 'name': 'Annemler'},
      });
      isIn(app, [second]);
      await app.wait(tester, app.read(sessionProvider.notifier).reload());
      await tester.settle();
      expect(app.path, isNot(Links.sharing));
    },
  );

  testApp('leaving by oneself ends at the same place', me: 'zeynep', (
    tester,
    app,
  ) async {
    app.server.on('POST $familyPath/leave', (_) {
      app.server.forget(familyPath);
      isIn(app, const []);
      return null;
    });
    await app.open(tester, path: Links.family);
    await tester.settle();
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
    await tester.tap(find.text(app.l10n.familyLeave));
    await tester.settle();
    await tester.tap(find.text(app.l10n.familyLeave).last);
    await tester.settle();
    await tester.settle();
    expect(app.path, '/start/family');
    expect(await kept(app), isEmpty);
  });

  testApp('those who stay do not see them any more', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    expect(find.textContaining('Zeynep'), findsWidgets);
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(who: [...everybody]..remove('zeynep')),
      )
      ..answer(
        'GET $familyPath/locations',
        locationsJson(who: [...everybody]..remove('zeynep')),
      )
      ..emit('family.changed');
    await tester.settle();
    await tester.settle();
    expect(find.textContaining('Zeynep'), findsNothing);
    expect(find.textContaining('Nermin'), findsWidgets);
  });
}
