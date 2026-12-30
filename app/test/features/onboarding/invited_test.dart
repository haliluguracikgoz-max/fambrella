import 'package:fambrella/app/link_opener.dart';

import '../../support/app.dart';
import 'newcomer.dart';

/// Somebody is called into a family. The link may be opened at any moment: before the app
/// has ever been used, in the middle of signing in, by somebody whose sign-in has ended,
/// or by somebody who has a family already.
void main() {
  const code = 'K7M4PX';
  const link = 'https://www.fambrella.online/i/$code';

  Future<void> open(WidgetTester tester, TestApp app) async {
    app.read(linkOpenerProvider).open(link);
    await tester.pumpAndSettle();
  }

  /// What lies below the page on top. Nothing of signing in may be left there.
  List<String> below(TestApp app) => [
    for (final match in app.router.routerDelegate.currentConfiguration.matches)
      match.matchedLocation,
  ];

  /// The back gesture of the phone.
  Future<void> back(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
  }

  testApp('while the code is on its way', me: null, (tester, app) async {
    Newcomer(app).invite(code);
    await app.open(tester, path: Links.welcome);
    await app.press(tester, app.l10n.authStart);
    await tester.enterText(find.byType(FbTextField), 'nermin@example.com');
    await app.press(tester, app.l10n.authSendCode);
    final page = app.path;
    // They look for the code in their mail, and find the invitation there as well.
    await open(tester, app);
    expect(app.path, page, reason: 'the code has to be typed first');

    await tester.enterText(find.byType(FbCodeField), '482913');
    await tester.pumpAndSettle();
    expect(app.path, '/start/name');
    await app.press(tester, app.l10n.coreContinue);
    expect(app.path, Links.invite(code));
    expect(below(app), [Links.invite(code)]);
    await app.press(tester, app.l10n.onboardingAccept, settle: false);
    await app.isWelcomed(tester);
    expect(app.path, Links.startSharing);
  });

  testApp('by somebody whose sign-in has ended', me: null, (tester, app) async {
    await app.settings.set(
      'user.known',
      '{"id":"user-ayse","email":"ayse@example.com"}',
    );
    await app.settings.set('user.setup', 'done');
    Newcomer.invitation(app, code);
    await app.open(tester, path: Links.signIn);
    expect(app.read(stageProvider), AppStage.signInAgain);
    await app.press(tester, app.l10n.authSendCode);
    await open(tester, app);
    expect(app.path, startsWith(Links.signIn));

    await tester.enterText(find.byType(FbCodeField), '482913');
    await tester.pumpAndSettle();
    expect(app.path, Links.invite(code));
    expect(below(app), isNot(contains(startsWith(Links.signIn))));
    await app.press(tester, app.l10n.onboardingDecline);
    expect(app.path, Links.home);
  });

  testApp('back from there leads home, too', me: null, (tester, app) async {
    await app.settings.set(
      'user.known',
      '{"id":"user-ayse","email":"ayse@example.com"}',
    );
    await app.settings.set('user.setup', 'done');
    Newcomer.invitation(app, code);
    await app.open(tester, path: Links.signIn);
    await app.press(tester, app.l10n.authSendCode);
    await open(tester, app);
    await tester.enterText(find.byType(FbCodeField), '482913');
    await tester.pumpAndSettle();
    expect(app.path, Links.invite(code));
    await back(tester);
    expect(app.path, Links.home);
  });

  testApp('by somebody who has a family already', (tester, app) async {
    Newcomer.invitation(app, code);
    await app.open(tester);
    await open(tester, app);
    expect(app.path, Links.invite(code));
    expect(find.text('Ayşe seni davet ediyor'), findsOne);
    await app.press(tester, app.l10n.onboardingDecline);
    expect(app.path, Links.home);
  });

  testApp('a no before the first family leads to the other ways', (
    tester,
    app,
  ) async {
    Newcomer(app, name: 'Nermin').invite(code);
    await app.settings.set('user.answered', 'name');
    await app.open(tester, path: Links.start, leadsTo: '/start/family');
    await open(tester, app);
    expect(app.path, Links.invite(code));
    await app.press(tester, app.l10n.onboardingDecline);
    expect(app.path, '/start/family');
  });

  testApp('back keeps the invitation, and it is found again', (
    tester,
    app,
  ) async {
    Newcomer(app, name: 'Nermin').invite(code);
    await app.settings.set('user.answered', 'name');
    await app.open(tester, path: Links.start, leadsTo: '/start/family');
    await open(tester, app);
    await back(tester);
    expect(app.path, '/start/family');
    expect(app.read(keptInviteProvider), code);
  });

  testApp('one that is used up says so and leads on', (tester, app) async {
    Newcomer(app, name: 'Nermin');
    app.server.answer('GET /invites/$code', {'valid': false});
    await app.settings.set('user.answered', 'name');
    await app.open(tester, path: Links.start, leadsTo: '/start/family');
    await open(tester, app);
    expect(find.text(app.l10n.coreInviteGone), findsWidgets);
    await app.press(tester, app.l10n.coreContinue);
    expect(app.path, '/start/family');
    expect(app.read(keptInviteProvider), isNull);
  });
}
