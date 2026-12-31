import 'package:clock/clock.dart';
import 'package:fambrella/features/auth/ui/code_screen.dart';

import '../../support/app.dart';

void main() {
  const send = 'POST /auth/otp';

  Future<void> askForCode(WidgetTester tester, TestApp app) async {
    await app.open(tester, path: Links.signIn);
    await tester.settle();
    await tester.enterText(find.byType(FbTextField), 'ayse@example.com');
    await tester.tap(find.byType(FbButton).last);
    await tester.settle();
    expect(app.path, CodeScreen.path);
  }

  testApp('usually the code is simply in the mail', me: null, (
    tester,
    app,
  ) async {
    await askForCode(tester, app);
    expect(find.text(app.l10n.authCodeTitle), findsOneWidget);
    expect(find.textContaining('yeni hesap'), findsNothing);
  });

  testApp(
    'when too many ask, somebody new reads from when on it works, and nobody is told '
    'whether they have an account',
    me: null,
    (tester, app) async {
      final from = clock.now().add(const Duration(hours: 3));
      app.server.answer(send, {'newcomersFrom': timeToJson(from)});
      await askForCode(tester, app);
      expect(find.text(app.l10n.authCodeKnownTitle), findsOneWidget);
      expect(find.textContaining('Yeniysen 12:41 itibarıyla'), findsOneWidget);

      // Asked for once more too early: what was said still holds.
      app.server.on(
        send,
        (_) => throw const FakeError(
          429,
          'rate_limited',
          details: {'retryAfterSec': 20},
        ),
      );
      await tester.pump(const Duration(seconds: 61));
      await tester.tapOnText(find.textRange.ofSubstring('Tekrar gönder'));
      await tester.settle();
      expect(find.textContaining('Yeniysen 12:41 itibarıyla'), findsOneWidget);

      app.server.answer(send, {'newcomersFrom': null});
      await tester.pump(const Duration(seconds: 61));
      await tester.tapOnText(find.textRange.ofSubstring('Tekrar gönder'));
      await tester.settle();
      expect(find.text(app.l10n.authCodeTitle), findsOneWidget);
    },
  );
}
