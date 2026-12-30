import 'dart:async';

import '../support/app.dart';

void main() {
  /// Asks from the page that is open, like the button of a feature.
  Future<bool> ask(WidgetTester tester) =>
      ensureHealthConsent(tester.element(find.byType(FbPage).last));

  testApp('whoever has said yes is not asked again', (tester, app) async {
    await app.open(tester, path: Links.settings);
    await tester.pumpAndSettle();
    expect(await ask(tester), isTrue);
    expect(app.path, Links.settings);
  });

  testApp('without a yes the page opens, and going back means no', (
    tester,
    app,
  ) async {
    app.server.answer('GET /me', {
      'user': {...userJson(), 'consents': <String, Object?>{}},
      'memberships': [membershipJson()],
      'licence': licenceJson(),
    });
    await app.open(tester, path: Links.settings);
    await tester.pumpAndSettle();
    expect(app.read(userProvider)!.agreesTo(ConsentKind.health), isFalse);

    bool? answer;
    unawaited(ask(tester).then((yes) => answer = yes));
    await tester.pumpAndSettle();
    expect(app.path, Links.healthConsent);
    app.router.pop();
    await tester.pumpAndSettle();
    expect(answer, isFalse);
    expect(app.path, Links.settings);

    unawaited(ask(tester).then((yes) => answer = yes));
    await tester.pumpAndSettle();
    app.router.pop(true);
    await tester.pumpAndSettle();
    expect(answer, isTrue);
  });
}
