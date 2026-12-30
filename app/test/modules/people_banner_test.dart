import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  Future<(Rect, Rect)> wordsAndButton(
    WidgetTester tester,
    double textScale,
  ) async {
    await pumpFb(
      tester,
      look: Look(textScale: textScale),
      (context) => Scaffold(
        body: Center(
          child: PeopleBanner(
            people: const [],
            title: 'Geht’s dir gut?',
            onTap: () {},
            action: FbButton(
              'Mir geht’s gut',
              dense: true,
              expand: false,
              onPressed: () {},
            ),
          ),
        ),
      ),
    );
    return (
      tester.getRect(find.text('Geht’s dir gut?')),
      tester.getRect(find.byType(FbButton)),
    );
  }

  testWidgets('the answer stands beside the question', (tester) async {
    final (words, button) = await wordsAndButton(tester, 1);
    expect(button.left, greaterThan(words.right));
    expect(button.center.dy, closeTo(words.center.dy, 1));
  });

  testWidgets('and below it where the words need the line', (tester) async {
    final (words, button) = await wordsAndButton(tester, 2);
    expect(button.top, greaterThanOrEqualTo(words.bottom));
    expect(words.width, greaterThan(150), reason: 'Nothing makes them smaller');
  });
}
