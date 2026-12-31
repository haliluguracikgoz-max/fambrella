import 'dart:async';

import 'package:flutter/material.dart' show Navigator;

import '../features/family/family_samples.dart';
import '../support/app.dart';

/// Who is told first when something is wrong with Nermin.
void main() {
  const call = 'PUT $familyPath/members/nermin/close-contacts';

  Future<void> show(
    WidgetTester tester,
    TestApp app, [
    String memberId = 'nermin',
  ]) async {
    await app.open(tester);
    unawaited(
      showCloseContactsSheet(
        tester.element(find.byType(Navigator).last),
        memberId,
      ),
    );
    await tester.settle();
  }

  /// The marks from the top, `0` for whoever is not chosen.
  List<int?> places(WidgetTester tester) => [
    for (final mark in tester.widgetList<FbCheckMark>(find.byType(FbCheckMark)))
      mark.place,
  ];

  /// The page behind the sheet has the same people.
  Finder inSheet(String text) =>
      find.descendant(of: find.byType(FbSheet), matching: find.text(text));

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.tap(inSheet(text));
    await tester.settle();
  }

  testApp('they are told in the order of the taps', (tester, app) async {
    app.server.answer(call, memberJson('nermin'));
    await show(tester, app);
    expect(find.text('Nermin için önce kim haber alsın?'), findsOneWidget);
    // Ayşe, Mehmet, Zeynep, Can, Kemal. Ayşe was chosen before.
    expect(inSheet('Ayşe (sen)'), findsOneWidget);
    expect(places(tester), [1, 0, 0, 0, 0]);

    await tap(tester, 'Kemal');
    await tap(tester, 'Mehmet');
    expect(places(tester), [1, 3, 0, 0, 2]);
    // Whoever comes after somebody who is taken away moves up.
    await tap(tester, 'Ayşe (sen)');
    expect(places(tester), [0, 2, 0, 0, 1]);

    await tap(tester, 'Kaydet');
    expect(app.server.called(call).single.body, {
      'memberIds': ['kemal', 'mehmet'],
    });
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('a screen reader says the place', (tester, app) async {
    final semantics = tester.ensureSemantics();
    await show(tester, app);
    await tap(tester, 'Kemal');
    expect(
      tester.getSemantics(inSheet('Kemal')),
      isSemantics(label: 'Kemal\n2', isChecked: true, hasTapAction: true),
    );
    expect(
      tester.getSemantics(inSheet('Mehmet')),
      isSemantics(label: 'Mehmet', isChecked: false, hasTapAction: true),
    );
    semantics.dispose();
  });

  testApp('nobody is an answer too, then it is the whole family', (
    tester,
    app,
  ) async {
    app.server.answer(call, memberJson('nermin'));
    await show(tester, app);
    expect(
      find.text('Kimse seçili değilse önce ailenin bir yetişkini haber alır'),
      findsOneWidget,
    );
    await tap(tester, 'Ayşe (sen)');
    await tap(tester, 'Kaydet');
    expect(app.server.called(call).single.body, {'memberIds': <String>[]});
  });

  testApp('nobody is told about a change that is none', (tester, app) async {
    await show(tester, app);
    await tap(tester, 'Kaydet');
    expect(app.server.called(call), isEmpty);
    expect(find.byType(FbSheet), findsNothing);

    // Taken away and put back at the same place.
    await show(tester, app);
    await tap(tester, 'Ayşe (sen)');
    await tap(tester, 'Ayşe (sen)');
    await tap(tester, 'Kaydet');
    expect(app.server.called(call), isEmpty);
  });

  testApp('what was chosen stays when it cannot be sent', (tester, app) async {
    await show(tester, app);
    await tap(tester, 'Mehmet');
    app.setOnline(false);
    await tap(tester, 'Kaydet');
    expect(find.byType(FbProblem), findsOneWidget);
    expect(places(tester), [1, 2, 0, 0, 0]);

    app
      ..setOnline(true)
      ..server.answer(call, memberJson('nermin'));
    await tap(tester, 'Kaydet');
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('whose app is off can stay, but it says so', (tester, app) async {
    closeContactsOff(app, ['ayse', 'mehmet'], ['mehmet']);
    await show(tester, app);
    expect(inSheet('Fambrella telefonunda kapalı'), findsOneWidget);
    expect(places(tester), [1, 2, 0, 0, 0]);
    expect(
      [
        for (final mark in tester.widgetList<FbCheckMark>(
          find.byType(FbCheckMark),
        ))
          if (mark.value) mark.isIdle,
      ],
      [false, true],
      reason: 'green would say that Mehmet hears it',
    );
    const instead = 'Bu yüzden ailedeki diğer herkes haber alır';
    expect(inSheet(instead), findsNothing);

    // Now nobody is left who would hear it.
    await tap(tester, 'Ayşe (sen)');
    expect(places(tester), [0, 1, 0, 0, 0]);
    expect(inSheet(instead), findsOneWidget);
    expect(find.textContaining('Kimse seçili değilse'), findsNothing);
    await tap(tester, 'Kemal');
    expect(inSheet(instead), findsNothing);
  });

  testApp('whoever only stands in is not ticked, so nobody saves them', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          'ayse': appOffJson(),
          'nermin': {
            'closeContactIds': ['ayse'],
            'alarmContactIds': ['mehmet'],
          },
        },
      ),
    );
    await show(tester, app);
    expect(places(tester), [1, 0, 0, 0, 0]);
    // Mehmet hears an alarm as long as nobody was chosen.
    const instead = 'Bu yüzden ailedeki diğer herkes haber alır';
    expect(inSheet(instead), findsNothing);
  });

  testApp('when nobody at all would hear it, it says that', (
    tester,
    app,
  ) async {
    app.server.answer(
      'GET $familyPath',
      familyJson(who: ['ayse', 'mehmet'], change: {'mehmet': appOffJson()}),
    );
    await show(tester, app, 'ayse');
    expect(inSheet('Şu an kimse haber almaz'), findsOneWidget);
  });

  testApp('for myself it says "sen"', (tester, app) async {
    await show(tester, app, 'ayse');
    expect(find.text('Senin için önce kim haber alsın?'), findsOneWidget);
    expect(inSheet('Ayşe (sen)'), findsNothing);
    expect(places(tester), [1, 0, 0, 0, 0]);
  });
}
