import 'dart:async';

import 'package:flutter/material.dart' show Navigator;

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
    app.server.answer(call, null);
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
    app.server.answer(call, null);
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
      ..server.answer(call, null);
    await tap(tester, 'Kaydet');
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('for myself it says "sen"', (tester, app) async {
    await show(tester, app, 'ayse');
    expect(find.text('Senin için önce kim haber alsın?'), findsOneWidget);
    expect(inSheet('Ayşe (sen)'), findsNothing);
    expect(places(tester), [1, 0, 0, 0, 0]);
  });
}
