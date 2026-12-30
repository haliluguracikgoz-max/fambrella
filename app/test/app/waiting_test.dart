import 'dart:async';

import 'package:fambrella/app/link_opener.dart';
import 'package:flutter/material.dart';

import '../features/simple/simple_samples.dart';
import '../features/sos/sos_samples.dart';
import '../support/app.dart';

/// Something waits for the server, and before the answer is there the person calls for
/// help. The answer then takes nothing away from the own SOS, says nothing above it and
/// leaves the finger alone that holds "Güvendeyim".
void main() {
  final own = Links.sos('sos-1');

  /// The SOS has begun outside the app, for example with the button at the side.
  Future<void> callForHelp(WidgetTester tester, TestApp app) async {
    app.runsSos();
    app.read(linkOpenerProvider).open('fambrella://sos/sos-1');
    await tester.settle();
    expect(app.path, own);
  }

  /// Holds "Güvendeyim". In the middle of it [happens], and it counts all the same.
  Future<void> endWhile(
    WidgetTester tester,
    TestApp app,
    VoidCallback happens,
  ) async {
    final bar = tester.getRect(find.byType(FbHoldBar));
    final finger = await holdDown(
      tester,
      find.byType(FbHoldBar),
      const Duration(milliseconds: 900),
    );
    happens();
    await tester.settle();
    expect(app.path, own);
    expect(tester.getRect(find.byType(FbHoldBar)), bar);
    expect(find.byType(SnackBar), findsNothing);
    expect(app.phone.alert.calls, isEmpty);
    await tester.pump(const Duration(milliseconds: 400));
    expect(app.phone.alert.calls, ['confirmOwner', 'endSos sos-1 safe']);
    await finger.up();
    await tester.settle();
  }

  for (final (look, me, home) in [
    ('', 'ayse', Links.home),
    (', with the big buttons', 'nermin', Links.simple),
  ]) {
    void prepare(TestApp app) {
      if (me == 'nermin') bigButtons(app);
    }

    testApp('a sheet closes itself and not the SOS$look', me: me, (
      tester,
      app,
    ) async {
      prepare(app);
      final answer = Completer<Json>();
      app.server.on('PATCH /me', (_) => answer.future);
      await app.open(tester, path: home);
      await tester.settle();
      final top = app.router.routerDelegate.navigatorKey.currentContext!;
      unawaited(showPhoneSheet(top));
      await tester.settle();
      await tester.enterText(find.byType(TextField), '+90 555 000 00 09');
      await tester.tap(find.text(app.l10n.coreSave));
      await tester.settle();
      expect(app.server.called('PATCH /me'), hasLength(1));

      await callForHelp(tester, app);
      await endWhile(tester, app, () => answer.complete(userJson(id: me)));
      expect(app.path, home);
      expect(find.byType(TextField), findsNothing);
      expect(find.byType(FbSheet), findsNothing);
    });

    testApp('a page leaves when its turn comes$look', me: me, (
      tester,
      app,
    ) async {
      prepare(app);
      await app.open(tester, path: home);
      await tester.settle();
      final answer = Completer<void>();
      final top = app.router.routerDelegate.navigatorKey.currentContext!;
      unawaited(
        Navigator.of(top).push(
          MaterialPageRoute<void>(builder: (_) => _WaitingPage(answer.future)),
        ),
      );
      await tester.settle();

      await callForHelp(tester, app);
      await endWhile(tester, app, answer.complete);
      expect(app.path, home);
      expect(find.byType(_WaitingPage), findsNothing);
    });

    testApp('no message of another page is above it$look', me: me, (
      tester,
      app,
    ) async {
      prepare(app);
      await app.open(tester, path: home);
      await tester.settle();
      final top = app.router.routerDelegate.navigatorKey.currentContext!;
      showFbToast(top, 'Silindi', actionLabel: 'Geri al', onAction: () {});
      await tester.settle();
      expect(find.text('Silindi'), findsOneWidget);

      await callForHelp(tester, app);
      expect(find.text('Silindi'), findsNothing);
      await endWhile(tester, app, () => showFbToast(top, 'Silinemedi'));
      expect(app.path, home);
      // What the page of the SOS says itself is there.
      expect(find.byType(SnackBar), findsOneWidget);
      expect(find.text(app.l10n.sosMistake), findsOneWidget);
    });
  }

  testApp('nor where the own SOS stands in its tab', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    final top = app.router.routerDelegate.navigatorKey.currentContext!;
    showFbToast(top, 'Silindi', actionLabel: 'Geri al', onAction: () {});
    await tester.settle();
    app.runsSos();
    app.router.go(Links.emergency);
    await tester.settle();
    expect(find.byType(FbHoldBar), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
    showFbToast(top, 'Silinemedi');
    await tester.settle();
    expect(find.byType(SnackBar), findsNothing);
  });
}

/// As the pages of the app do it: leaves once the server has answered.
class _WaitingPage extends StatefulWidget {
  const _WaitingPage(this.answer);

  final Future<void> answer;

  @override
  State<_WaitingPage> createState() => _WaitingPageState();
}

class _WaitingPageState extends State<_WaitingPage> {
  @override
  void initState() {
    super.initState();
    unawaited(_leave());
  }

  Future<void> _leave() async {
    await widget.answer;
    if (mounted) whenInFront(context, Navigator.of(context).pop);
  }

  @override
  Widget build(BuildContext context) =>
      const FbPage(title: 'Bekleyen sayfa', body: SizedBox.shrink());
}
