import 'dart:async';

import 'package:flutter/material.dart' show Navigator, TextField;

import '../support/app.dart';

/// The number of somebody else. My own is in the tests of the settings.
void main() {
  const call = 'PATCH $familyPath/members/nermin';

  Future<void> show(WidgetTester tester, TestApp app) async {
    await app.open(tester);
    await tester.settle();
    unawaited(
      showPhoneSheet(
        tester.element(find.byType(Navigator).last),
        member: app.read(familyNowProvider)!.member('nermin'),
      ),
    );
    await tester.settle();
  }

  testApp('is typed as at home and sent for that person', (tester, app) async {
    app.server
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'nermin': {'phone': null},
          },
        ),
      )
      ..answer(call, memberJson('nermin'));
    await show(tester, app);
    expect(find.text('Nermin hangi numaradan aransın?'), findsOneWidget);
    // Nothing to save as long as nothing stands there.
    expect(tester.widget<FbButton>(find.byType(FbButton)).onPressed, isNull);

    await tester.enterText(find.byType(TextField), '0555 000 00 05');
    await tester.pump();
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(app.server.called(call).single.body, {'phone': '+905550000005'});
    expect(app.server.called('PATCH /me'), isEmpty);
    expect(find.byType(FbSheet), findsNothing);
  });

  testApp('says so when the server refuses, and keeps what was typed', (
    tester,
    app,
  ) async {
    app.server.on(call, (_) => throw const FakeError(403, 'forbidden'));
    await show(tester, app);
    await tester.enterText(find.byType(TextField), '0555 000 00 09');
    await tester.pump();
    await tester.tap(find.text('Kaydet'));
    await tester.settle();
    expect(find.byType(FbProblem), findsOneWidget);
    expect(find.text('0555 000 00 09'), findsOneWidget);
  });
}
