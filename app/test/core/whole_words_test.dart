import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

/// The net has to catch what it was made for, and nothing else.
void main() {
  Future<void> pump(
    WidgetTester tester,
    Widget child, {
    double width = 200,
    Look look = Look.trHuge,
  }) => pumpFb(
    tester,
    (_) => Center(
      child: SizedBox(width: width, child: child),
    ),
    look: look,
  );

  Matcher complains(String words) => throwsA(
    isA<TestFailure>().having(
      (failure) => failure.message,
      'message',
      contains(words),
    ),
  );

  Text words(BuildContext context, String text) =>
      Text(text, style: context.type.body);

  testWidgets('a word that goes on in the next line', (tester) async {
    await pump(
      tester,
      Builder(builder: (context) => words(context, 'Bin Verbunden')),
      width: 120,
    );
    expect(
      () => expectWholeWords(tester),
      complains('"Verbunden" is broken inside, on a line of 120'),
    );
  });

  testWidgets('a word that shrinks below its style', (tester) async {
    Widget row(BuildContext context, double room) => Align(
      child: SizedBox(
        width: room,
        child: FbWholeWords(child: words(context, 'Verbunden')),
      ),
    );
    await pump(tester, Builder(builder: (context) => row(context, 60)));
    expect(
      () => expectWholeWords(tester),
      complains('"Verbunden" is drawn in'),
    );
    await pump(tester, Builder(builder: (context) => row(context, 130)));
    expectWholeWords(tester);
  });

  testWidgets('a word that is wider than any page may shrink, not break', (
    tester,
  ) async {
    const long = 'Benachrichtigungseinstellungen';
    Widget title(BuildContext context) => Text(long, style: context.type.title);
    await pump(
      tester,
      Builder(builder: (context) => FbWholeWords(child: title(context))),
      width: 320,
    );
    expectWholeWords(tester);
    await pump(tester, Builder(builder: title), width: 320);
    expect(() => expectWholeWords(tester), complains('is broken inside'));

    // Somebody has fallen asleep on the keyboard.
    await pump(
      tester,
      Builder(builder: (context) => words(context, 'm' * 60)),
      width: 320,
    );
    expectWholeWords(tester);
  });

  testWidgets('words that wrap between each other are fine', (tester) async {
    await pump(
      tester,
      Builder(
        builder: (context) => Column(
          children: [
            words(context, 'Seit 3 Tagen mit der Familie verbunden'),
            words(context, 'E-Mail-Adresse'),
            const Icon(FbIcons.phone),
          ],
        ),
      ),
    );
    expectWholeWords(tester);
  });

  testWidgets('what nobody sees does not count', (tester) async {
    await pump(
      tester,
      Builder(
        builder: (context) => Column(
          children: [
            Offstage(child: words(context, 'Benachrichtigungen')),
            Opacity(opacity: 0, child: words(context, 'Benachrichtigungen')),
          ],
        ),
      ),
    );
    expectWholeWords(tester);
  });
}
