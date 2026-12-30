import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late List<String> completed;
  late TextEditingController code;

  setUp(() {
    completed = [];
    code = TextEditingController();
  });

  Future<void> show(
    WidgetTester tester, {
    bool letters = false,
    bool enabled = true,
  }) => tester.pumpWidget(
    MaterialApp(
      theme: fbTheme(brightness: Brightness.light, arabic: false),
      localizationsDelegates: L10n.localizationsDelegates,
      supportedLocales: L10n.supportedLocales,
      home: Scaffold(
        body: FbCodeField(
          controller: code,
          letters: letters,
          enabled: enabled,
          onCompleted: completed.add,
        ),
      ),
    ),
  );

  Future<void> type(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pump();
  }

  testWidgets('the sixth digit completes the code', (tester) async {
    await show(tester);
    await type(tester, '48291');
    expect(completed, isEmpty);
    await type(tester, '482913');
    expect(completed, ['482913']);
  });

  testWidgets('digits of an Arabic and a Persian keyboard count', (
    tester,
  ) async {
    await show(tester);
    await type(tester, '٤٨٢٩١٣');
    expect(completed, ['482913']);
    await type(tester, '');
    await type(tester, '۴۸۲۹۱۰');
    expect(completed, ['482913', '482910']);
  });

  testWidgets('a pasted mail gives its code, wherever it stands', (
    tester,
  ) async {
    await show(tester);
    await type(tester, 'Fambrella, 30.12.2026\nKodun: 482 913. 10 dakika.');
    expect(completed, ['482913']);
  });

  testWidgets('a whole code pasted behind the first digits replaces them', (
    tester,
  ) async {
    await show(tester);
    await type(tester, '48');
    await type(tester, '48735120');
    expect(completed, ['735120']);
  });

  testWidgets('deleting goes backwards through the boxes', (tester) async {
    await show(tester);
    await type(tester, '482');
    await type(tester, '48');
    expect(code.text, '48');
    expect(find.text('2'), findsNothing);
  });

  testWidgets('nothing changes while the code is checked', (tester) async {
    await show(tester);
    await type(tester, '482913');
    await show(tester, enabled: false);
    await type(tester, '48291');
    expect(code.text, '482913');
  });

  testWidgets('an invitation gives its code from the link or the text', (
    tester,
  ) async {
    await show(tester, letters: true);
    await type(tester, 'k7m4px');
    await type(tester, '');
    await type(
      tester,
      'Ayşe seni davet ediyor: https://www.fambrella.online/i/R2D2C3 '
      'Kod 48 saat geçerli.',
    );
    await type(tester, '');
    await type(tester, 'Katılma kodun: H4WX9Q');
    expect(completed, ['K7M4PX', 'R2D2C3', 'H4WX9Q']);
  });

  testWidgets('back from the mail with a copy, one tap pastes it', (
    tester,
  ) async {
    var copied = 'Giriş kodun: 482913';
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      return switch (call.method) {
        'Clipboard.hasStrings' => {'value': true},
        'Clipboard.getData' => {'text': copied},
        _ => null,
      };
    });
    addTearDown(
      () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
    );
    Future<void> leaveAndReturn() async {
      for (final state in const [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pump();
      await tester.pump();
    }

    await show(tester);
    expect(find.text('Paste'), findsNothing);
    await leaveAndReturn();
    await tester.tap(find.text('Paste'));
    await tester.pump();
    expect(completed, ['482913']);
    expect(find.text('Paste'), findsNothing);

    copied = 'milk and bread';
    code.clear();
    await leaveAndReturn();
    await tester.tap(find.text('Paste'));
    await tester.pump();
    expect(completed, ['482913']);
    expect(find.text('There’s no code in what you copied'), findsOne);
    await tester.pumpAndSettle();
  });
}
