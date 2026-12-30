import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

/// The net has to catch what it was made for, and nothing else.
void main() {
  Widget button({double size = 100, String label = 'Yardım'}) => Semantics(
    button: true,
    label: label,
    onTap: () {},
    excludeSemantics: true,
    child: GestureDetector(
      onTap: () {},
      child: ColoredBox(
        color: Colors.red,
        child: SizedBox.square(dimension: size),
      ),
    ),
  );

  void expectProblem(WidgetTester tester, String words) => expect(
    () => expectTouchable(tester),
    throwsA(
      isA<TestFailure>().having(
        (failure) => failure.message,
        'message',
        allOf(contains('"Yardım"'), contains(words)),
      ),
    ),
  );

  Widget stack(List<Widget> children) => Center(
    child: SizedBox(
      width: 300,
      height: 300,
      child: Stack(clipBehavior: Clip.none, children: children),
    ),
  );

  testWidgets('a button in a box of its own is fine', (tester) async {
    await pumpFb(
      tester,
      (_) => stack([Positioned(left: 50, top: 50, child: button())]),
    );
    expectTouchable(tester);
  });

  testWidgets('a box of height 0 that overflows', (tester) async {
    await pumpFb(
      tester,
      (_) => stack([
        Positioned(
          left: 0,
          right: 0,
          top: 150,
          height: 0,
          child: OverflowBox(maxHeight: double.infinity, child: button()),
        ),
      ]),
    );
    expectProblem(tester, 'its middle');
  });

  testWidgets('one half hangs out of the parent', (tester) async {
    await pumpFb(
      tester,
      (_) => stack([Positioned(left: 50, top: -40, child: button())]),
    );
    expectProblem(tester, 'does not feel the finger');
  });

  testWidgets('something invisible lies on top', (tester) async {
    await pumpFb(
      tester,
      (_) => stack([
        Positioned(left: 50, top: 50, child: button()),
        Positioned.fill(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: (_) {},
          ),
        ),
      ]),
    );
    expectProblem(tester, 'is covered everywhere');
  });

  testWidgets('a sign that covers a corner is fine', (tester) async {
    await pumpFb(
      tester,
      (_) => stack([
        Positioned(left: 50, top: 50, child: button()),
        const Positioned(
          left: 110,
          top: 80,
          child: ColoredBox(
            color: Colors.blue,
            child: SizedBox.square(dimension: 40),
          ),
        ),
      ]),
    );
    expectTouchable(tester);
  });

  testWidgets('gaps between words do not feel the finger', (tester) async {
    await pumpFb(
      tester,
      (_) => Center(
        child: Semantics(
          label: 'Yardım',
          child: GestureDetector(
            onTap: () {},
            child: const Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [Text('Bir'), Text('İki')],
            ),
          ),
        ),
      ),
    );
    expect(() => expectTouchable(tester), throwsA(isA<TestFailure>()));
  });

  testWidgets('what lies behind a dialog does not count', (tester) async {
    late BuildContext page;
    await pumpFb(tester, (context) {
      page = context;
      return Center(child: button());
    });
    showDialog<void>(
      context: page,
      builder: (_) => Center(child: button(label: 'Tamam', size: 200)),
    ).ignore();
    await tester.pumpAndSettle();
    expectTouchable(tester);
  });

  testWidgets('what is scrolled away does not count', (tester) async {
    await pumpFb(
      tester,
      (_) => ListView(
        children: [
          for (var i = 0; i < 30; i++)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: button(size: 70, label: '$i'),
            ),
        ],
      ),
    );
    expectTouchable(tester);
    await tester.drag(find.byType(ListView), const Offset(0, -333));
    await tester.pumpAndSettle();
    expectTouchable(tester);
  });

  /// A list that ends [visible] below the top of a round button.
  Future<void> pumpStrip(
    WidgetTester tester,
    double visible, {
    bool isDead = false,
  }) {
    const red = ColoredBox(
      color: Colors.red,
      child: SizedBox.square(dimension: 52),
    );
    return pumpFb(
      tester,
      (_) => Align(
        alignment: Alignment.topCenter,
        child: SizedBox(
          height: 200 + visible,
          child: ListView(
            children: [
              const SizedBox(height: 200),
              Center(
                child: Semantics(
                  button: true,
                  label: 'Yardım',
                  onTap: () {},
                  child: ClipOval(
                    child: isDead
                        ? red
                        : GestureDetector(onTap: () {}, child: red),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  testWidgets('a strip of a round button feels nothing at its ends', (
    tester,
  ) async {
    for (final visible in [9.0, 12.0, 20.0, 40.0]) {
      await pumpStrip(tester, visible);
      expectTouchable(tester);
    }
  });

  testWidgets('but it has to feel the finger in its middle', (tester) async {
    await pumpStrip(tester, 12, isDead: true);
    expectProblem(tester, 'its middle');
  });

  testWidgets('text fields, switches and the round buttons', (tester) async {
    await pumpFb(
      tester,
      (_) => Material(
        child: Column(
          children: [
            const FbTextField(label: 'Ad'),
            FbSwitchRow(title: 'Bildirim', value: true, onChanged: (_) {}),
            FbHoldButton(label: 'SOS', onHeld: () {}),
            FbButton('Kaydet', onPressed: () {}),
            const FbButton('Kapalı', onPressed: null),
          ],
        ),
      ),
    );
    expectTouchable(tester);
  });
}
