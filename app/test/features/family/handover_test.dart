import 'dart:async';

import 'package:flutter/material.dart' show TextField;

import '../../support/app.dart';
import 'family_samples.dart';

/// The founder gives the family to somebody else, for example before the account goes.
void main() {
  const call = 'POST $familyPath/owner';

  /// Opens the page as the settings do. The list has what it answered.
  Future<List<bool?>> show(
    WidgetTester tester,
    TestApp app, {
    String id = familyId,
  }) async {
    final answers = <bool?>[];
    await app.open(tester, path: Links.settings);
    unawaited(app.router.push<bool>(Links.handover(id)).then(answers.add));
    await tester.settle();
    return answers;
  }

  List<String> people(WidgetTester tester) => [
    for (final row in tester.widgetList<FbChoiceRow>(find.byType(FbChoiceRow)))
      '${row.title}${row.selected ? ' *' : ''}',
  ];

  testApp('only grown-ups who are here can take over, an admin first', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        who: ['nermin', 'elif', 'can', 'ayse', 'mehmet', 'kemal'],
        change: {
          'kemal': {'role': 'adult'},
        },
        invited: [invitedJson('Selin')],
      ),
    );
    await show(tester, app);
    // Also in the bar, where it shows as soon as the page is scrolled.
    expect(find.text('Yılmaz ailesi kime devredilsin?'), findsWidgets);
    expect(find.textContaining('Hesabını silmeden önce'), findsOneWidget);
    expect(people(tester), ['Mehmet *', 'Kemal', 'Nermin']);
  });

  testApp('the family goes to whoever is chosen', (tester, app) async {
    app.server.answer(call, familyJson());
    final answers = await show(tester, app);
    await tester.tap(find.text('Nermin'));
    await tester.settle();
    expect(people(tester), ['Mehmet', 'Nermin *', 'Kemal']);

    await tester.tap(find.text('Aileyi devret'));
    await tester.settle();
    expect(app.server.called(call).single.body, {'memberId': 'nermin'});
    expect(answers, [true]);
    expect(find.text('Ailenin yeni ana yöneticisi: Nermin'), findsOneWidget);
  });

  testApp('it can be another family than the one on screen', (
    tester,
    app,
  ) async {
    final other = familyJson(who: ['ayse', 'elif']);
    (other['members']! as List<Json>).last['role'] = 'adult';
    final kaya = {
      ...other,
      'family': {'id': 'kaya', 'name': 'Kaya ailesi'},
    };
    app.server
      ..answer('GET /families/kaya', kaya)
      ..answer('POST /families/kaya/owner', kaya);
    final answers = await show(tester, app, id: 'kaya');
    expect(find.text('Kaya ailesi kime devredilsin?'), findsWidgets);
    expect(people(tester), ['Elif *']);
    await tester.tap(find.text('Aileyi devret'));
    await tester.settle();
    expect(answers, [true]);
    expect(app.server.called(call), isEmpty);
  });

  testApp('without an answer the family is still mine, and I can try again', (
    tester,
    app,
  ) async {
    app.server.on(call, (_) => throw const LostAnswer());
    final answers = await show(tester, app);
    await tester.tap(find.text('Aileyi devret'));
    await tester.settle();
    expect(find.byType(FbProblem), findsOneWidget);
    expect(answers, isEmpty);

    app.server.answer(call, familyJson());
    await tester.tap(find.text('Aileyi devret'));
    await tester.settle();
    expect(answers, [true]);
  });

  testApp('the family can be deleted instead, after one more question', (
    tester,
    app,
  ) async {
    app.server.answer('DELETE $familyPath', null);
    final answers = await show(tester, app);
    await tester.tap(find.text('Aileyi de sil'));
    await tester.settle();
    expect(find.text('“Yılmaz ailesi” silinsin mi?'), findsOneWidget);
    expect(
      find.textContaining('SOS’lar artık buradaki kimseye ulaşmaz'),
      findsOneWidget,
    );
    await tester.tap(find.text('Vazgeç'));
    await tester.settle();
    expect(app.server.called('DELETE $familyPath'), isEmpty);
    expect(answers, isEmpty);

    await tester.tap(find.text('Aileyi de sil'));
    await tester.settle();
    await tester.tap(find.text('Aileyi sil'));
    await tester.settle();
    expect(app.server.called('DELETE $familyPath'), hasLength(1));
    expect(answers, [true]);
  });

  testApp('from a child or a caregiver nobody can take over: invite first', (
    tester,
    app,
  ) async {
    final alone = familyJson(who: ['ayse', 'can', if (FbBuild.health) 'elif']);
    app.server.answer('GET $familyPath', alone);
    final answers = await show(tester, app);
    expect(people(tester), isEmpty);
    // It is no question then.
    expect(find.textContaining('kime devredilsin?'), findsNothing);
    expect(find.text('Aileyi devralacak yetişkin yok'), findsWidgets);
    expect(
      find.text('Önce bir yetişkini davet et ya da aileyi de sil.'),
      findsOneWidget,
    );
    expect(find.text('Aileyi devret'), findsNothing);
    expect(find.text('Aileyi de sil'), findsOneWidget);

    await tester.tap(find.text('Birini davet et'));
    await tester.settle();
    expect(app.path, Links.inviteSomebody);

    // Once somebody is here the page asks its question.
    app.router.pop();
    app.server
      ..answer('GET $familyPath', familyJson(who: ['ayse', 'can', 'mehmet']))
      ..emit('member.changed', {'memberId': 'mehmet'});
    await tester.settle();
    expect(people(tester), ['Mehmet *']);
    expect(answers, isEmpty);
  });

  testApp('the invitation is for the family in question', (tester, app) async {
    app.server
      ..answer('GET /families/kaya', {
        ...familyJson(who: ['ayse', 'can']),
        'family': {'id': 'kaya', 'name': 'Kaya ailesi'},
      })
      ..answer('GET /families/kaya/invites', listToJson(const []));
    await show(tester, app, id: 'kaya');
    await tester.tap(find.text('Birini davet et'));
    await tester.settle();
    expect(app.path, Links.inviteSomebody);
    expect(app.read(activeFamilyProvider), 'kaya');
  });

  if (FbBuild.billing) {
    testApp('while the app is off nobody can be invited', (tester, app) async {
      closeApp(app);
      app.server.answer('GET $familyPath', familyJson(who: ['ayse', 'can']));
      await show(tester, app);
      expect(find.text('Aileyi devralacak yetişkin yok'), findsWidgets);
      expect(
        find.text('Hesabını silmek için aileyi de silmen gerekir.'),
        findsOneWidget,
      );
      expect(find.text('Birini davet et'), findsNothing);
      expect(find.text('Aileyi de sil'), findsOneWidget);
    });
  }

  testApp('the account goes as soon as the family has somebody else', (
    tester,
    app,
  ) async {
    var isMine = true;
    app.server
      ..on(call, (_) {
        isMine = false;
        return familyJson();
      })
      ..on('DELETE /me', (_) {
        if (!isMine) return null;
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
    await app.open(tester, path: '/settings/delete');
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'SİL');
    await tester.pump();
    await tester.tap(find.widgetWithText(FbButton, 'Hesabımı sil'));
    await tester.settle();
    expect(app.path, Links.handover(familyId));

    await tester.tap(find.text('Aileyi devret'));
    await tester.settle();
    expect(app.server.called('DELETE /me'), hasLength(2));
    expect(app.read(sessionProvider), isA<SignedOut>());
  });
}
