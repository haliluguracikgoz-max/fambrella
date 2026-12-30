import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  Widget onGround(BuildContext context, Widget child) => Scaffold(
    backgroundColor: context.colors.ground,
    body: ListView(padding: EdgeInsets.zero, children: [child]),
  );

  group('a row', () {
    testWidgets('has no arrow, also when it can be tapped', (tester) async {
      await pumpFb(
        tester,
        (context) => onGround(context, FbRow(title: 'Mehmet', onTap: () {})),
      );
      expect(find.byIcon(FbIcons.caretRight), findsNothing);
    });

    testWidgets('has one that ends at the margin when asked for', (
      tester,
    ) async {
      await pumpFb(
        tester,
        (context) =>
            onGround(context, FbRow(title: 'Bugün', arrow: true, onTap: () {})),
      );
      // The sign has 4 px of air on its own right side.
      expect(tester.getRect(find.byIcon(FbIcons.caretRight)).right, 344);
    });
  });

  group('choices', () {
    Widget choices(BuildContext context, {void Function(int)? onTap}) =>
        onGround(
          context,
          Column(
            children: [
              for (final (i, title) in ['Tam konum', 'Kapalı'].indexed)
                FbChoiceRow(
                  title: title,
                  subtitle: i == 0 ? 'Nerede olduğunu görür' : null,
                  selected: i == 0,
                  onTap: () => onTap?.call(i),
                ),
            ],
          ),
        );

    testWidgets('have the ring at the margin and the words at 60', (
      tester,
    ) async {
      final taps = <int>[];
      await pumpFb(tester, (context) => choices(context, onTap: taps.add));
      expect(tester.getRect(find.byType(FbRadioMark).first).left, 20);
      expect(tester.getRect(find.text('Tam konum')).left, 60);
      expect(
        tester.getCenter(find.byType(FbRadioMark).first).dy,
        tester.getCenter(find.text('Tam konum')).dy,
        reason: 'the ring belongs to the first line',
      );
      expect(tester.getSize(find.byType(FbChoiceRow).last).height, 48);

      await tester.tap(find.text('Kapalı'));
      expect(taps, [1]);
      expectTouchable(tester);
    });

    testWidgets('are read as one of several', (tester) async {
      await pumpFb(tester, choices);
      expect(
        tester.getSemantics(find.text('Tam konum')),
        isSemantics(
          label: 'Tam konum\nNerede olduğunu görür',
          isInMutuallyExclusiveGroup: true,
          hasCheckedState: true,
          isChecked: true,
          hasTapAction: true,
        ),
      );
    });

    testWidgets('start at the other side in Arabic', (tester) async {
      await pumpFb(tester, choices, look: Look.ar);
      expect(tester.getRect(find.byType(FbRadioMark).first).right, 340);
      expect(tester.getRect(find.text('Tam konum')).right, 300);
    });
  });

  group('two answers', () {
    Widget answers(
      BuildContext context, {
      String no = 'Şimdi değil',
      String yes = 'Kabul ediyorum',
      List<String>? taps,
      bool busy = false,
    }) => onGround(
      context,
      Padding(
        padding: FbSpace.page,
        child: FbAnswers(
          no: no,
          onNo: () => taps?.add('no'),
          yes: yes,
          onYes: () => taps?.add('yes'),
          busy: busy,
        ),
      ),
    );

    Finder button(String label) =>
        find.ancestor(of: find.text(label), matching: find.byType(FbButton));

    testWidgets('stand side by side, "no" at the start', (tester) async {
      final taps = <String>[];
      await pumpFb(tester, (context) => answers(context, taps: taps));
      final no = tester.getRect(button('Şimdi değil'));
      final yes = tester.getRect(button('Kabul ediyorum'));
      expect((no.left, yes.right, no.top), (20, 340, yes.top));
      expect(yes.left - no.right, 8);
      expect(yes.width / no.width, closeTo(1.4, 0.001));

      await tester.tap(button('Şimdi değil'));
      await tester.tap(button('Kabul ediyorum'));
      expect(taps, ['no', 'yes']);
    });

    testWidgets('turn around in Arabic', (tester) async {
      await pumpFb(tester, answers, look: Look.ar);
      expect(tester.getRect(button('Şimdi değil')).right, 340);
    });

    for (final (why, look, yes) in [
      ('with large text', Look.deLarge, 'Kabul ediyorum'),
      ('with long words', Look.tr, 'Bildirimlere her zaman izin ver'),
    ]) {
      testWidgets('stand below each other $why, "yes" on top', (tester) async {
        await pumpFb(
          tester,
          (context) => answers(context, yes: yes),
          look: look,
        );
        final first = tester.getRect(button(yes));
        final second = tester.getRect(button('Şimdi değil'));
        expect(second.top - first.bottom, 8);
        expect((first.left, first.right), (20, 340));
        expect((second.left, second.right), (20, 340));
      });
    }

    testWidgets('wait together', (tester) async {
      final taps = <String>[];
      await pumpFb(
        tester,
        (context) => answers(context, taps: taps, busy: true),
      );
      await tester.tap(button('Şimdi değil'));
      await tester.tap(find.byType(FbSpinner));
      expect(taps, isEmpty);
    });
  });

  testWidgets('a sheet asks with a title, its button stands as on a page', (
    tester,
  ) async {
    final style = <String, double?>{};
    double bottomOf(String label) => tester
        .getRect(
          find.ancestor(of: find.text(label), matching: find.byType(FbButton)),
        )
        .bottom;

    await pumpFb(tester, (context) {
      style['title'] = context.type.title.fontSize;
      return FbPage(
        title: 'Sayfa',
        body: const SizedBox(),
        bottom: FbButton('Devam', onPressed: () {}),
      );
    }, statusBar: true);
    final onPage = bottomOf('Devam');

    await pumpFb(
      tester,
      (context) => Align(
        alignment: Alignment.bottomCenter,
        child: FbSheet(
          title: 'Emin misin?',
          actions: [FbButton('Evet', onPressed: () {})],
          children: const [],
        ),
      ),
      statusBar: true,
    );
    expect(bottomOf('Evet'), onPage);
    expect(onPage, 800 - 32);
    expect(
      tester.widget<Text>(find.text('Emin misin?')).style!.fontSize,
      style['title'],
    );
  });

  test('an empty ring can be seen on every surface', () {
    for (final c in [FbColors.light, FbColors.dark]) {
      for (final behind in [c.card, c.ground]) {
        final ring = Color.alphaBlend(c.ring, behind).computeLuminance();
        final surface = behind.computeLuminance();
        final (light, dark) = ring > surface
            ? (ring, surface)
            : (surface, ring);
        expect(
          (light + 0.05) / (dark + 0.05),
          greaterThanOrEqualTo(3),
          reason: '${c.brightness}',
        );
      }
    }
  });
}
