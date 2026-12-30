import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cached.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';
import '../support/spoken.dart';

void main() {
  const empty = FbEmpty(title: 'Henüz ilaç yok', icon: FbIcons.pill);

  /// The middle of the message and the middle of the room it has: from below [above] to
  /// the bottom margin of the page.
  void expectInTheMiddle(WidgetTester tester, {required Finder above}) {
    final message = tester.getRect(
      find.descendant(
        of: find.bySubtype<FbMessage>(),
        matching: find.byType(Column),
      ),
    );
    final top = tester.getRect(above).bottom;
    // The optical middle is higher than the exact one, see the margins of a message.
    final middle = (top + 24 + 800 - 24 - 20 - 96) / 2;
    expect(message.center.dy, moreOrLessEquals(middle, epsilon: 24));
    expect(message.center.dx, 180);
  }

  Widget page(AsyncValue<Cached<List<String>>> value, {Widget? bottom}) =>
      FbPage(
        title: 'İlaçlar',
        bottom: bottom,
        body: FbData(
          value: value,
          onRetry: () {},
          isEmpty: (meds) => meds.isEmpty,
          empty: empty,
          builder: (context, meds) =>
              Column(children: [for (final med in meds) FbRow(title: med)]),
        ),
      );

  testWidgets('an empty state sits in the middle', (tester) async {
    await pumpFb(
      tester,
      (_) => page(AsyncData(Cached(const [], at: shotTime))),
      statusBar: true,
    );
    expectInTheMiddle(tester, above: find.text('İlaçlar').last);
  });

  testWidgets('also with a button below and without a title', (tester) async {
    await pumpFb(
      tester,
      (_) => FbPage(
        body: empty,
        bottom: FbButton('Ekle', onPressed: () {}),
      ),
      statusBar: true,
    );
    final message = tester.getCenter(find.text('Henüz ilaç yok')).dy;
    final button = tester.getRect(find.byType(FbButton)).top;
    expect(message, moreOrLessEquals((56 + 28 + button - 72) / 2, epsilon: 24));
  });

  testWidgets('also below the note about being offline', (tester) async {
    await pumpFb(
      tester,
      (_) => page(
        AsyncData(
          Cached(const [], at: shotTime, problem: const ApiError.offline()),
        ),
      ),
      statusBar: true,
    );
    expectInTheMiddle(tester, above: find.byType(FbOfflineNote));
  });

  testWidgets('also an error', (tester) async {
    await pumpFb(
      tester,
      (_) => page(const AsyncError(ApiError.offline(), StackTrace.empty)),
      statusBar: true,
    );
    expectInTheMiddle(tester, above: find.text('İlaçlar').last);
  });

  testWidgets('content begins at the top, and little of it does not scroll', (
    tester,
  ) async {
    await pumpFb(
      tester,
      (_) => page(AsyncData(Cached(const ['Aspirin'], at: shotTime))),
      statusBar: true,
    );
    final title = tester.getRect(find.text('İlaçlar').last).bottom;
    expect(tester.getRect(find.byType(FbRow)).top - title, lessThan(32));
    final position = tester
        .state<ScrollableState>(find.byType(Scrollable).first)
        .position;
    expect(position.maxScrollExtent, 0);
  });

  testWidgets('its title can be held, and nothing tells that', (tester) async {
    var held = 0;
    Future<String> show({VoidCallback? onTitleHeld}) async {
      await pumpFb(
        tester,
        (_) => FbPage(
          title: 'Market',
          onTitleHeld: onTitleHeld,
          body: const SizedBox(height: 2000),
        ),
      );
      return spokenBy(tester);
    }

    Future<void> hold(Finder title, {required int seconds}) async {
      final finger = await holdDown(
        tester,
        title,
        Duration(seconds: seconds, milliseconds: 50),
      );
      await finger.up();
      await tester.pump();
    }

    final plain = await show();
    await hold(find.text('Market').last, seconds: 2);
    expect(await show(onTitleHeld: () => held++), plain);

    await tester.tap(find.text('Market').last);
    await hold(find.text('Market').last, seconds: 1);
    expect(held, 0);
    await hold(find.text('Market').last, seconds: 2);
    expect(held, 1);

    // Scrolled away, it stands in the bar.
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -300));
    await tester.pump(const Duration(seconds: 1));
    await hold(find.text('Market').first, seconds: 2);
    expect(held, 2);
  });

  testWidgets('a button that appears does not disturb who is writing', (
    tester,
  ) async {
    var isTouched = false;
    await pumpFb(
      tester,
      (_) => StatefulBuilder(
        builder: (context, setState) => FbPage(
          title: 'Not',
          bottom: isTouched ? FbButton('Kaydet', onPressed: () {}) : null,
          body: Column(
            children: [
              const SizedBox(height: 900),
              TextField(onChanged: (_) => setState(() => isTouched = true)),
              const SizedBox(height: 900),
            ],
          ),
        ),
      ),
    );
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -700));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.byType(TextField));
    await tester.pump(const Duration(seconds: 1));
    final before = tester.getTopLeft(find.byType(TextField));

    await tester.enterText(find.byType(TextField), 'S');
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Kaydet'), findsOneWidget);
    expect(tester.getTopLeft(find.byType(TextField)), before);
    final field = tester.widget<EditableText>(find.byType(EditableText));
    expect(field.focusNode.hasFocus, isTrue);
  });

  testWidgets('a message that is larger than the screen can be scrolled', (
    tester,
  ) async {
    await pumpFb(
      tester,
      (_) => page(
        AsyncData(
          Cached(const [], at: shotTime, problem: const ApiError.offline()),
        ),
      ),
      look: Look.trHuge.copyWith(size: const Size(320, 420)),
    );
    expect(tester.takeException(), isNull);
    final position = tester
        .state<ScrollableState>(find.byType(Scrollable).first)
        .position;
    expect(position.maxScrollExtent, greaterThanOrEqualTo(0));
  });

  group('the words of a message', () {
    /// Whether they are as large as a title, and not like a heading.
    Future<bool> areTitle(WidgetTester tester, Widget page) async {
      await pumpFb(tester, (_) => page);
      final words = find.text('Henüz yok');
      final type = tester.element(words).type;
      final size = tester.widget<Text>(words).style?.fontSize;
      expect(size, isIn([type.title.fontSize, type.heading.fontSize]));
      return size == type.title.fontSize;
    }

    const message = FbEmpty(title: 'Henüz yok');

    testWidgets('are the title of a page that has none', (tester) async {
      expect(await areTitle(tester, const FbPage(body: message)), isTrue);
    });

    testWidgets('stand below the title of the page', (tester) async {
      const page = FbPage(title: 'Listeler', body: message);
      expect(await areTitle(tester, page), isFalse);
    });

    testWidgets('are a title in a sheet only when it says so', (tester) async {
      const sheet = FbSheet(children: [message]);
      expect(await areTitle(tester, sheet), isFalse);
      const alone = FbTitleAbove(isThere: false, child: sheet);
      expect(await areTitle(tester, alone), isTrue);
    });
  });
}
