import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  group('a row of chips', () {
    Widget days(int chosen) => Scaffold(
      body: FbChipRow(
        chosen: chosen,
        children: [
          for (var day = 30; day > 0; day--)
            FbChip(label: 'Pzt $day', selected: day == chosen, onTap: () {}),
        ],
      ),
    );

    Rect chip(WidgetTester tester, int day) =>
        tester.getRect(find.widgetWithText(FbChip, 'Pzt $day'));

    testWidgets('starts at the margin', (tester) async {
      await pumpFb(tester, (_) => days(0));
      await tester.pump();
      expect(chip(tester, 30).left, FbSpace.margin);
    });

    testWidgets('has the chosen one in the middle at once', (tester) async {
      await pumpFb(tester, (_) => days(12));
      await tester.pump();
      expect(chip(tester, 18).center.dx, closeTo(180, 1));
    });

    testWidgets('moves when another one is chosen', (tester) async {
      var chosen = 12;
      late StateSetter change;
      await pumpFb(
        tester,
        (_) => StatefulBuilder(
          builder: (_, set) {
            change = set;
            return days(chosen);
          },
        ),
      );
      await tester.pump();
      change(() => chosen = 29);
      await tester.pump();
      await tester.pump(FbMotion.fast);
      await tester.pump(FbMotion.fast);
      expect(chip(tester, 1).right, 360 - FbSpace.margin);
    });

    testWidgets('begins at the right in Arabic', (tester) async {
      await pumpFb(tester, (_) => days(0), look: Look.ar);
      await tester.pump();
      expect(chip(tester, 30).right, 360 - FbSpace.margin);
    });
  });

  testWidgets('the map knows what the sheet covers when it rests', (
    tester,
  ) async {
    final sheet = DraggableScrollableController();
    final cover = SheetCover(sheet, sizes: const [0.2, 0.5, 0.9], most: 0.5);
    addTearDown(sheet.dispose);
    addTearDown(cover.dispose);
    final heard = <double>[];
    cover.addListener(() => heard.add(cover.value));
    await pumpFb(
      tester,
      (_) => FbMapPage(
        cover: cover,
        map: _Free.new,
        sheet: FbMapSheet(
          controller: sheet,
          sizes: cover.sizes,
          initial: 0.5,
          slivers: const [SliverToBoxAdapter(child: SizedBox(height: 900))],
        ),
      ),
    );
    expect(cover.value, 0.5);
    expect(_Free.of(tester), const EdgeInsets.only(top: 56, bottom: 400));

    Future<void> pull(double by) async {
      await tester.drag(find.byType(FbHandle), Offset(0, by));
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await pull(300);
    expect(sheet.size, closeTo(0.2, 0.001));
    expect(heard, [closeTo(0.2, 0.001)], reason: 'once, not all the way down');
    expect(_Free.of(tester).bottom, closeTo(160, 1));

    // Pulled over the whole map: it looks where it looked at half height.
    await pull(-700);
    expect(sheet.size, closeTo(0.9, 0.001));
    expect(cover.value, 0.5);
  });

  group('a sheet on the map', () {
    late StateSetter change;
    late DraggableScrollableController sheet;
    var about = 'Zeynep';

    Future<void> show(WidgetTester tester, {required double initial}) async {
      sheet = DraggableScrollableController();
      addTearDown(sheet.dispose);
      await pumpFb(
        tester,
        (_) => StatefulBuilder(
          builder: (_, set) {
            change = set;
            return FbMapSheet(
              controller: sheet,
              about: about,
              sizes: const [0.2, 0.5, 0.9],
              initial: initial,
              slivers: [
                SliverList.builder(
                  itemCount: 40,
                  itemBuilder: (_, i) => FbRow(title: '$about $i'),
                ),
              ],
            );
          },
        ),
      );
    }

    Future<void> wait(WidgetTester tester) async {
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('stays in the hand while something new arrives', (
      tester,
    ) async {
      await show(tester, initial: 0.2);
      final finger = await tester.startGesture(
        tester.getCenter(find.byType(FbHandle)),
      );
      await finger.moveBy(const Offset(0, -20));
      await finger.moveBy(const Offset(0, -100));
      await tester.pump();
      final held = sheet.size;
      expect(held, inExclusiveRange(0.25, 0.45));
      change(() {});
      await wait(tester);
      expect(sheet.size, held);
      await finger.up();
      await wait(tester);
      expect([0.2, 0.5], contains(closeTo(sheet.size, 0.001)));
    });

    testWidgets('begins at the top when it speaks of somebody else', (
      tester,
    ) async {
      await show(tester, initial: 0.9);
      await tester.drag(find.text('Zeynep 5'), const Offset(0, -400));
      await wait(tester);
      expect(find.text('Zeynep 0'), findsNothing);
      change(() => about = 'Can');
      await wait(tester);
      expect(find.text('Can 0'), findsOneWidget);
      expect(sheet.size, 0.9, reason: 'It stays as high as it was');
    });
  });

  testWidgets('the map knows how high a panel is, also when it grows', (
    tester,
  ) async {
    late StateSetter change;
    var isLong = false;
    await pumpFb(
      tester,
      (_) => StatefulBuilder(
        builder: (_, set) {
          change = set;
          return FbMapPage.panel(
            map: _Free.new,
            panel: FbMapPanel(
              title: 'Nerede?',
              bottom: [FbButton('Seç', onPressed: () {})],
              children: [SizedBox(height: isLong ? 2000 : 100)],
            ),
          );
        },
      ),
    );
    await tester.pump();
    final panel = tester.getSize(find.byType(FbMapPanel)).height;
    expect(_Free.of(tester).bottom, panel);

    change(() => isLong = true);
    await tester.pump();
    await tester.pump();
    expect(_Free.of(tester).bottom, 800 * 0.82);
    // The button is never pushed out of sight.
    expect(tester.getRect(find.byType(FbButton)).bottom, 800 - FbSpace.item);
  });

  testWidgets('a page with a map leads back', (tester) async {
    var isBack = false;
    await pumpFb(
      tester,
      (_) => FbMapPage.panel(
        map: _Free.new,
        panel: const SizedBox.shrink(),
        onBack: () => isBack = true,
      ),
      statusBar: true,
    );
    final arrow = find.byType(FbIconButton);
    expect(tester.getTopLeft(arrow), const Offset(20, 36));
    await tester.tap(arrow);
    expect(isBack, isTrue);
  });
}

/// Stands for a map and remembers what covers it.
class _Free extends StatelessWidget {
  const _Free(this.padding);

  final EdgeInsets padding;

  static EdgeInsets of(WidgetTester tester) =>
      tester.widget<_Free>(find.byType(_Free)).padding;

  @override
  Widget build(BuildContext context) => const ColoredBox(color: Colors.white);
}
