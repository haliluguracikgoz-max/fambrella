import 'package:fambrella/features/settings/data/sign_ins.dart';

import '../../support/app.dart';
import 'settings_samples.dart';

void main() {
  const signOut = 'DELETE /me/devices/new';
  const isIn = 'Yeni giriş: Pixel 9';
  const isOut = 'Çıkış yapıldı: Pixel 9';

  testApp('a new sign-in is signed out from its notification', (
    tester,
    app,
  ) async {
    await app.open(tester);
    await tester.settle();
    // The page has never been open, but the settings may have asked before.
    keepDevices(app, newSignInJson);
    app.phone.core.emit(const LinkOpened('fambrella://devices'));
    await tester.settle();
    expect(app.path, Links.devices);
    expect(find.text('Oturumun 2 cihazda açık'), findsWidgets);
    expect(find.text(isIn), findsOneWidget);
    expect(find.text('09:38, ana cihazın oldu'), findsOneWidget);

    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    // At once, without a question.
    expect(app.server.called(signOut), hasLength(1));
    expect(find.text(isOut), findsOneWidget);
    expect(find.text(isIn), findsNothing);
    expect(
      find.textContaining('e-postanın şifresini de değiştir'),
      findsOneWidget,
    );
    expect(find.text('Oturumun yalnızca bu cihazda açık'), findsWidgets);
  });

  testApp('shows a sign-in the saved list does not know yet', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.settings);
    await tester.settle();
    expect(find.text('1'), findsOneWidget);
    keepDevices(app, newSignInJson);
    app.phone.core.emit(const LinkOpened('fambrella://devices'));
    await tester.settle();
    expect(find.text(isIn), findsOneWidget);
  });

  testApp('without internet it says that the other one is still signed in', (
    tester,
    app,
  ) async {
    keepDevices(app, newSignInJson);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    expect(find.textContaining('oturum hâlâ açık'), findsOneWidget);
    expect(find.text(isIn), findsOneWidget);
    // Nothing happens behind the back of the person later on.
    expect(app.read(outboxProvider).items, isEmpty);

    app.setOnline(true);
    await tester.settle();
    expect(app.server.called(signOut), isEmpty);
    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    expect(find.text(isOut), findsOneWidget);
    expect(find.textContaining('oturum hâlâ açık'), findsNothing);
  });

  testApp('one that is out already counts as signed out', (tester, app) async {
    keepDevices(app, newSignInJson);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    // Signed out on the tablet in the meantime.
    keepDevices(app, [newSignInJson.last]);
    app.server.on(signOut, (_) => throw const FakeError(404, 'not_found'));
    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    expect(find.text(isOut), findsOneWidget);
  });

  testApp('"Bendim" puts out the light for good', (tester, app) async {
    keepDevices(app, newSignInJson);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    await tester.tap(find.text('Bendim'));
    await tester.settle();
    expect(find.text(isIn), findsNothing);
    expect(find.text('Pixel 9'), findsOneWidget);
    expect(find.text('Ana cihaz'), findsOneWidget);
    expect(app.server.called(signOut), isEmpty);

    // As after a restart: only what is saved on the phone counts.
    app.container.invalidate(knownSignInsProvider);
    await tester.settle();
    expect(find.text(isIn), findsNothing);

    // The next sign-in on the same phone is a new one.
    keepDevices(app, [
      {...newSignInJson.first, 'signedInAt': ago(Duration.zero)},
      newSignInJson.last,
    ]);
    await tester.fling(find.byType(FbRow).first, const Offset(0, 400), 1000);
    await tester.settle();
    expect(find.text(isIn), findsOneWidget);
  });

  testApp('another device becomes the main one or is signed out', (
    tester,
    app,
  ) async {
    keepDevices(app, [
      deviceJson('mine', model: 'Galaxy S24', current: true, main: true),
      deviceJson(
        'tablet',
        kind: 'tablet',
        model: 'Galaxy Tab S9',
        signedIn: const Duration(days: 300),
        seen: const Duration(hours: 2),
      ),
    ]);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    expect(find.text('Bu telefon, ana cihazın'), findsOneWidget);
    expect(find.text('Son kullanım: 2 saat önce'), findsOneWidget);
    // The phone in the hand has nothing to offer here.
    await tester.tap(find.text('Galaxy S24'));
    await tester.settle();
    expect(find.byType(FbSheet), findsNothing);

    await tester.tap(find.text('Galaxy Tab S9'));
    await tester.settle();
    await tester.tap(find.text('Ana cihaz yap'));
    await tester.settle();
    expect(app.server.called('PATCH /me/devices/tablet').single.body, {
      'main': true,
    });
    expect(find.byType(FbSheet), findsNothing);
    expect(find.text('Ana cihaz'), findsOneWidget);
    expect(find.text('Bu telefon'), findsOneWidget);

    await tester.tap(find.text('Galaxy Tab S9'));
    await tester.settle();
    expect(find.text('Ana cihaz yap'), findsNothing);
    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    expect(app.server.called('DELETE /me/devices/tablet'), hasLength(1));
    expect(find.text('Galaxy Tab S9'), findsNothing);
  });

  testApp('the sheet of a device says when nothing has happened', (
    tester,
    app,
  ) async {
    keepDevices(app, [
      deviceJson('mine', model: 'Galaxy S24', current: true, main: true),
      deviceJson('old', signedIn: const Duration(days: 300)),
    ]);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    await tester.tap(find.text('Pixel 9'));
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text('Çıkış yaptır'));
    await tester.settle();
    expect(find.byType(FbSheet), findsOneWidget);
    expect(find.textContaining('oturum hâlâ açık'), findsOneWidget);
  });

  testApp('with one device there is no main one to speak of', (
    tester,
    app,
  ) async {
    await app.open(tester, path: Links.devices);
    await tester.settle();
    expect(find.text('Oturumun yalnızca bu cihazda açık'), findsWidgets);
    expect(find.text('Bu telefon'), findsOneWidget);
    expect(find.textContaining('Alarmlar hepsinde çalar'), findsNothing);
  });

  testApp('one tap signs out everywhere else, and nothing behind their back', (
    tester,
    app,
  ) async {
    const others = 'Diğer tüm cihazlardan çıkış yaptır';
    keepDevices(app, [
      ...newSignInJson,
      deviceJson('tablet', kind: 'tablet', model: 'Galaxy Tab S9'),
    ]);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    app.setOnline(false);
    await tester.tap(find.text(others));
    await tester.settle();
    expect(find.textContaining('oturum hâlâ açık'), findsOneWidget);
    expect(app.read(outboxProvider).items, isEmpty);

    app.setOnline(true);
    await tester.settle();
    await tester.tap(find.text(others));
    await tester.settle();
    expect(app.server.called('DELETE /me/devices'), hasLength(1));
    expect(find.text('Oturumun yalnızca bu cihazda açık'), findsWidgets);
    expect(find.text(isOut), findsOneWidget);
    expect(find.text(others), findsNothing);
  });

  testApp('home asks about a new sign-in until somebody has answered', (
    tester,
    app,
  ) async {
    keepDevices(app, newSignInJson);
    await app.open(tester);
    await tester.settle();
    expect(find.text(isIn), findsOneWidget);
    await tester.tap(find.text('Bu sen miydin?'));
    await tester.settle();
    expect(app.path, Links.devices);
    await tester.tap(find.text('Bendim'));
    await tester.settle();
    app.router.go(Links.home);
    await tester.settle();
    expect(find.text('Bu sen miydin?'), findsNothing);
  });

  testApp('a sign-in shortly before the one on this phone is asked about too', (
    tester,
    app,
  ) async {
    Json tablet(int days) => deviceJson(
      'tablet',
      kind: 'tablet',
      model: 'Galaxy Tab S9',
      signedIn: Duration(days: days),
    );
    final mine = deviceJson(
      'mine',
      current: true,
      main: true,
      signedIn: const Duration(days: 2),
    );
    keepDevices(app, [mine, tablet(3)]);
    await app.open(tester, path: Links.devices);
    await tester.settle();
    expect(find.text('Yeni giriş: Galaxy Tab S9'), findsOneWidget);

    // What has been there for long is no news on a new phone.
    keepDevices(app, [mine, tablet(40)]);
    await tester.fling(find.byType(FbRow).first, const Offset(0, 400), 1000);
    await tester.settle();
    expect(find.text('Yeni giriş: Galaxy Tab S9'), findsNothing);
  });
}
