import 'dart:io';
import 'dart:ui';

import 'package:fambrella/core/l10n/language_controller.dart';

import '../domain/chat/chat_samples.dart';
import '../features/simple/simple_samples.dart';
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

  testApp('what a screen reader does while it reads aloud is nobody', (
    tester,
    app,
  ) async {
    final semantics = tester.ensureSemantics();
    await app.open(tester);
    await tester.settle();
    for (final action in const [
      SemanticsAction.didGainAccessibilityFocus,
      SemanticsAction.didLoseAccessibilityFocus,
      SemanticsAction.showOnScreen,
      SemanticsAction.focus,
      SemanticsAction.scrollUp,
      SemanticsAction.scrollDown,
    ]) {
      await assist(tester, 'Mesajlar', action);
      expect(reports(app), 0, reason: '$action');
    }
    semantics.dispose();
  });

  testApp('the question that opens by itself is nobody', me: 'nermin', (
    tester,
    app,
  ) async {
    bigButtons(app);
    await app.open(tester, path: Links.simple);
    await tester.settle();
    app.server
      ..checkins([
        checkinJson(kind: 'inactivity', from: const [], to: 'nermin'),
      ])
      ..emit('checkin.changed', {'id': 'question', 'memberId': 'nermin'});
    await tester.settle();
    expect(app.path, Links.checkin('question'));

    // The native side opens another page above it, for example the SOS of somebody.
    app.phone.core.emit(LinkOpened(Links.of(Links.today, family: familyId)));
    await tester.settle();
    expect(app.path, isNot(Links.checkin('question')));
    await leaveAndComeBack(tester);
    expect(reports(app), 0);
  });

  testApp('a page that opens from a notice is not reported from here', (
    tester,
    app,
  ) async {
    await app.open(tester);
    await tester.settle();
    app.phone.core.emit(LinkOpened(Links.of(Links.today, family: familyId)));
    await tester.settle();
    expect(app.path, Links.today);
    expect(reports(app), 0);
  });

  testApp('nor is a page that is drawn anew', (tester, app) async {
    await app.open(tester);
    await tester.settle();
    await app.wait(
      tester,
      app.read(languageProvider.notifier).choose(FbLanguage.en),
    );
    await tester.settle();
    expect(find.text('Messages'), findsWidgets);
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    await tester.settle();
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.settle();
    app.server.emit('family.changed');
    app.setOnline(false);
    await tester.settle();
    app.setOnline(true);
    await tester.settle();
    // The night goes by with the app open.
    await tester.pump(const Duration(hours: 15));
    await tester.settle();
    expect(reports(app), 0);
  });

  testApp('nor a voice that has come to its end', (tester, app) async {
    usePhoneFolder();
    final speaker = FakeLoudspeaker();
    teachChat(app);
    await tester.runAsync(() async {
      final path = await app.read(recordingsProvider).place('f7');
      File(path).writeAsBytesSync([1]);
    });
    await app.open(tester, path: Links.chat(familyId));
    await tester.settle();
    await tester.tap(find.bySemanticsLabel(app.l10n.chatPlay));
    await tester.settle();
    expect(speaker.calls, contains('play'));
    speaker.finish();
    await tester.settle();
    expect(reports(app), 0);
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
