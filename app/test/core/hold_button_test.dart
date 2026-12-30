import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  late int held;
  late int early;

  setUp(() => held = early = 0);

  Future<void> pumpButton(WidgetTester tester, {Look look = Look.tr}) => pumpFb(
    tester,
    (context) => Center(
      child: FbHoldButton(
        label: 'SOS',
        onHeld: () => held++,
        onReleasedEarly: () => early++,
      ),
    ),
    look: look,
  );

  testWidgets('sends only after two seconds, and only once', (tester) async {
    await pumpButton(tester);
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      const Duration(milliseconds: 1900),
    );
    expect(held, 0);
    await tester.pump(const Duration(milliseconds: 200));
    expect(held, 1);
    await tester.pump(const Duration(seconds: 5));
    await finger.up();
    await tester.pumpAndSettle();
    expect(held, 1);
    expect(early, 0);
  });

  testWidgets('does nothing when it is let go too early', (tester) async {
    await pumpButton(tester);
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      const Duration(milliseconds: 1900),
    );
    await finger.up();
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 5));
    expect(held, 0);
    expect(early, 1);
  });

  testWidgets('a trembling hand may slip a little', (tester) async {
    await pumpButton(tester);
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      Duration.zero,
    );
    for (var i = 0; i < 20; i++) {
      await finger.moveBy(Offset(i.isEven ? 14 : -12, i % 3 == 0 ? 10 : -6));
      await tester.pump(const Duration(milliseconds: 110));
    }
    await finger.up();
    await tester.pumpAndSettle();
    expect(held, 1);
  });

  testWidgets('can be felt', (tester) async {
    final felt = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'HapticFeedback.vibrate') {
          felt.add('${call.arguments}');
        }
        return null;
      },
    );
    await pumpButton(tester);
    final finger = await holdDown(
      tester,
      find.byType(FbHoldButton),
      const Duration(milliseconds: 2100),
    );
    await finger.up();
    await tester.pumpAndSettle();
    expect(felt, isNotEmpty);
    expect(felt.last, contains('heavy'));
  });

  testWidgets('a screen reader cannot hold: it asks once', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpButton(tester);
    tester.semantics.tap(find.semantics.byLabel('SOS'));
    await tester.pumpAndSettle();
    expect(held, 0);
    await tester.tap(find.text('Şimdi başlat'));
    await tester.pumpAndSettle();
    expect(held, 1);
    semantics.dispose();
  });

  testWidgets('FbHold gives the same press to any shape', (tester) async {
    var taps = 0;
    await pumpFb(
      tester,
      (_) => Center(
        child: FbHold(
          label: 'Yardım iste',
          onHeld: () => held++,
          onTap: () => taps++,
          tapLabel: 'Seçenekler',
          builder: (context, progress, {required isDown}) => ColoredBox(
            color: context.colors.card,
            child: SizedBox(
              width: 300,
              height: 120,
              child: AnimatedBuilder(
                animation: progress,
                builder: (_, _) =>
                    Text('${(progress.value * 100).round()} $isDown'),
              ),
            ),
          ),
        ),
      ),
    );
    expectTouchable(tester);
    await tester.tap(find.byType(FbHold));
    await tester.pumpAndSettle();
    expect((held, taps), (0, 1));
    final finger = await holdDown(
      tester,
      find.byType(FbHold),
      const Duration(seconds: 1),
    );
    expect(find.text('50 true'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 1100));
    await finger.up();
    await tester.pumpAndSettle();
    expect((held, taps), (1, 1));
    expect(find.text('0 false'), findsOneWidget);
  });

  group('FbHoldBar', () {
    Future<void> pumpBar(WidgetTester tester) => pumpFb(
      tester,
      (context) => Center(child: FbHoldBar('Güvendeyim', onHeld: () => held++)),
    );

    testWidgets('explains itself after a short tap', (tester) async {
      await pumpBar(tester);
      await tester.tap(find.byType(FbHoldBar));
      await tester.pump(const Duration(milliseconds: 300));
      expect(held, 0);
      expect(find.text('Basılı tut'), findsWidgets);
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      expect(find.text('Basılı tut'), findsNothing);
    });

    testWidgets('works when it is held', (tester) async {
      await pumpBar(tester);
      final finger = await holdDown(
        tester,
        find.byType(FbHoldBar),
        const Duration(milliseconds: 2100),
      );
      await finger.up();
      await tester.pumpAndSettle();
      expect(held, 1);
    });
  });
}
