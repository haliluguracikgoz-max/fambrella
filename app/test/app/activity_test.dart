import 'dart:ui';

import '../support/app.dart';

/// "Used the phone" ends the alarm about somebody who does not move. So only what a
/// person did may count, never what appeared on the screen by itself.
void main() {
  int reports(TestApp app) =>
      app.phone.core.calls.where((call) => call == 'reportActivity').length;

  /// Another app or the lock screen is in front, then this one again, as Android tells it.
  Future<void> leaveAndComeBack(WidgetTester tester) async {
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
      await tester.pump();
    }
    await tester.settle();
  }

  /// As Android passes on what TalkBack does with [words].
  Future<void> assist(
    WidgetTester tester,
    String words,
    SemanticsAction action,
  ) async {
    tester.platformDispatcher.onSemanticsActionEvent!(
      SemanticsActionEvent(
        type: action,
        viewId: tester.view.viewId,
        nodeId: tester.getSemantics(find.text(words).last).id,
      ),
    );
    await tester.settle();
  }

  testApp('starting and coming to the front is nobody', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    await leaveAndComeBack(tester);
    expect(reports(app), 0);
  });

  testApp('a finger is reported by the native side, not once more from here', (
    tester,
    app,
  ) async {
    await app.open(tester);
    await tester.settle();
    await tester.tap(find.text('Mesajlar').last);
    await tester.settle();
    expect(reports(app), 0);
  });

  testApp('one tap through a screen reader is one report', (tester, app) async {
    final semantics = tester.ensureSemantics();
    await app.open(tester);
    await tester.settle();

    // TalkBack does this by itself as soon as a page appears.
    await assist(tester, 'Mesajlar', SemanticsAction.didGainAccessibilityFocus);
    await assist(tester, 'Mesajlar', SemanticsAction.showOnScreen);
    expect(reports(app), 0);

    await assist(tester, 'Mesajlar', SemanticsAction.tap);
    expect(app.router.state.uri.path, Links.messages);
    expect(reports(app), 1);
    semantics.dispose();
  });

  testApp('nobody is signed in: nothing is reported', me: null, (
    tester,
    app,
  ) async {
    final semantics = tester.ensureSemantics();
    await app.open(tester, path: Links.welcome);
    await tester.settle();
    await assist(tester, app.l10n.authStart, SemanticsAction.tap);
    expect(reports(app), 0);
    semantics.dispose();
  });
}
