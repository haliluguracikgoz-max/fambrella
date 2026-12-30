import '../../support/app.dart';

void main() {
  shotGroup('auth');
  shotScreen('auth', 'welcome', Links.welcome, me: null);
  shotScreen('auth', 'email', Links.signIn, me: null);
  shotScreen(
    'auth',
    'code',
    Links.signIn,
    me: null,
    act: (tester, app) async {
      await tester.enterText(find.byType(FbTextField), 'ayse@example.com');
      await tester.tap(find.byType(FbButton).last);
    },
  );
}
