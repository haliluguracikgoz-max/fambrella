import 'dart:async';

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  late BuildContext page;
  var acted = 0;

  setUp(() => acted = 0);

  Future<void> open(WidgetTester tester, {bool Function()? isEmergency}) =>
      pumpFb(
        tester,
        (_) => FbToasts(
          isEmergency: isEmergency ?? () => false,
          child: Navigator(
            onGenerateRoute: (_) => MaterialPageRoute<void>(
              builder: (_) => FbPage(
                body: Builder(
                  builder: (context) {
                    page = context;
                    return const Text('Sayfa');
                  },
                ),
              ),
            ),
          ),
        ),
      );

  void act() => acted++;

  testWidgets('what is in front acts at once', (tester) async {
    await open(tester);
    expect(page.isInFront, isTrue);
    whenInFront(page, act);
    expect(acted, 1);
  });

  testWidgets('below a sheet it waits, and then acts once', (tester) async {
    await open(tester);
    unawaited(
      showFbSheet<void>(
        page,
        builder: (_) => const FbSheet(title: 'Üstte', children: []),
      ),
    );
    await tester.pumpAndSettle();
    expect(page.isInFront, isFalse);
    whenInFront(page, act);
    await tester.pump(const Duration(seconds: 5));
    expect(acted, 0);

    Navigator.of(tester.element(find.text('Üstte'))).pop();
    // Whoever asked for the sheet goes on with its answer at once.
    expect(page.isInFront, isTrue);
    await tester.pumpAndSettle();
    expect(acted, 1);
  });

  testWidgets('right after a page above it has closed it is in front', (
    tester,
  ) async {
    await open(tester);
    final above = Navigator.of(page).push(
      MaterialPageRoute<void>(
        builder: (_) => const FbPage(title: 'Üstte', body: SizedBox()),
      ),
    );
    var isInFront = false;
    unawaited(above.then((_) => isInFront = page.isInFront));
    await tester.pumpAndSettle();
    expect(page.isInFront, isFalse);
    Navigator.of(page).pop();
    await tester.pump();
    expect(isInFront, isTrue);
  });

  testWidgets('it waits for the finger that holds a button', (tester) async {
    await open(tester);
    Future<void> draw() {
      tester.binding.scheduleFrame();
      return tester.pump();
    }

    FbUndisturbed.begin();
    whenInFront(page, act);
    await draw();
    expect(acted, 0);
    FbUndisturbed.end();
    await draw();
    expect(acted, 1);
  });

  testWidgets('a page that is gone does nothing any more', (tester) async {
    await open(tester);
    FbUndisturbed.begin();
    whenInFront(page, act);
    await tester.pumpWidget(const SizedBox());
    FbUndisturbed.end();
    await tester.pump();
    expect(acted, 0);
  });

  testWidgets('a page in a tab that is not open is not in front', (
    tester,
  ) async {
    late BuildContext inTab;
    Future<void> show({required bool isOpen}) => pumpFb(
      tester,
      (_) => Offstage(
        offstage: !isOpen,
        child: Navigator(
          onGenerateRoute: (_) => MaterialPageRoute<void>(
            builder: (context) {
              inTab = context;
              return const SizedBox();
            },
          ),
        ),
      ),
    );
    await show(isOpen: false);
    expect(inTab.isInFront, isFalse);
    await show(isOpen: true);
    expect(inTab.isInFront, isTrue);
  });

  group('a message', () {
    Future<void> say(
      WidgetTester tester,
      BuildContext context, {
      bool isAboutHelp = false,
    }) async {
      showFbToast(context, 'Kaydedilemedi', isAboutHelp: isAboutHelp);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    final message = find.text('Kaydedilemedi');

    testWidgets('of a page below an emergency does not appear', (tester) async {
      await open(tester, isEmergency: () => true);
      unawaited(
        Navigator.of(page).push(
          MaterialPageRoute<void>(
            builder: (_) => const FbPage(title: 'SOS', body: SizedBox()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await say(tester, page);
      expect(message, findsNothing);
      await say(tester, page, isAboutHelp: true);
      expect(message, findsOneWidget);
    });

    testWidgets('of the emergency itself does', (tester) async {
      await open(tester, isEmergency: () => true);
      await say(tester, page);
      expect(message, findsOneWidget);
    });

    testWidgets('of another page appears on any other day', (tester) async {
      await open(tester);
      await say(tester, Navigator.of(page).context);
      expect(message, findsOneWidget);
    });
  });
}
