import '../../support/app.dart';

void main() {
  shotGroup('home');
  shotScreen('home', 'everybody', Links.home);
  shotScreen(
    'home',
    'person',
    Links.home,
    act: (tester, app) => tester.tap(find.text('Mehmet').first),
  );
}
