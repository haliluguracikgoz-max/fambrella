import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

const _names = ['Ayşe', 'Mehmet', 'Zeynep', 'Can', 'Nermin', 'Kemal', 'Elif'];

class _Home extends StatefulWidget {
  const _Home({this.count = 7, this.invite = true});

  final int count;
  final bool invite;

  @override
  State<_Home> createState() => _HomeState();
}

class _HomeState extends State<_Home> {
  String? lit;
  late int count = widget.count;

  void show({String? who, int? people}) => setState(() {
    lit = who;
    count = people ?? count;
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Align(
      alignment: Alignment.topCenter,
      child: FbCanopy(
        people: [
          for (final (i, name) in _names.take(count).indexed)
            FbCanopyPerson(id: name, name: name, colorIndex: i),
        ],
        selectedId: lit,
        onSelected: (id) => show(who: lit == id ? null : id),
        onInvite: widget.invite ? () {} : null,
      ),
    ),
  );
}

void main() {
  _HomeState home(WidgetTester tester) => tester.state(find.byType(_Home));

  double middleOf(WidgetTester tester, String name) =>
      tester.getCenter(find.text(name)).dx;

  for (final look in const [Look.tr, Look.ar, Look.trHuge]) {
    testWidgets('the lit panel turns to the middle, $look', (tester) async {
      await pumpFb(tester, (_) => const _Home(), look: look, statusBar: true);
      for (final name in [_names.first, _names[3], _names.last]) {
        home(tester).show(who: name);
        await tester.pumpAndSettle();
        expect(middleOf(tester, name), moreOrLessEquals(180, epsilon: 0.5));
      }
    });
  }

  testWidgets('a name runs its own way, so it is cut at its own end', (
    tester,
  ) async {
    const long = ['Büyükanneannem', 'عبدالرحمن'];
    for (final look in const [Look.tr, Look.ar]) {
      await pumpFb(
        tester,
        (_) => Column(
          children: [
            FbCanopy(
              people: [
                for (final (i, name) in long.indexed)
                  FbCanopyPerson(id: name, name: name, colorIndex: i),
              ],
              selectedId: null,
              onSelected: (_) {},
            ),
            SizedBox(
              height: 260,
              child: FbUmbrella(
                lit: 0,
                edge: 240,
                places: [
                  for (final name in long)
                    FbUmbrellaPlace(
                      id: name,
                      name: name,
                      face: (size) => SizedBox.square(dimension: size),
                    ),
                ],
              ),
            ),
          ],
        ),
        look: look,
      );
      for (final (name, direction) in [
        (long[0], TextDirection.ltr),
        (long[1], TextDirection.rtl),
      ]) {
        final texts = tester.widgetList<RichText>(
          find.descendant(of: find.text(name), matching: find.byType(RichText)),
        );
        expect(texts, hasLength(2), reason: '$name, $look');
        for (final text in texts) {
          expect(text.textDirection, direction, reason: '$name, $look');
        }
      }
    }
  });

  testWidgets('it takes 350 ms, and none with reduced motion', (tester) async {
    await pumpFb(tester, (_) => const _Home());
    home(tester).show(who: 'Can');
    // One frame to build, one from which the time counts.
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 175));
    expect(middleOf(tester, 'Can'), isNot(moreOrLessEquals(180, epsilon: 2)));
    await tester.pump(const Duration(milliseconds: 180));
    await tester.pump();
    expect(middleOf(tester, 'Can'), moreOrLessEquals(180, epsilon: 0.5));

    await pumpFb(
      tester,
      (_) => const _Home(count: 6),
      look: const Look(reduceMotion: true),
    );
    home(tester).show(who: 'Zeynep');
    await tester.pump();
    await tester.pump();
    expect(middleOf(tester, 'Zeynep'), moreOrLessEquals(180, epsilon: 0.5));
  });

  testWidgets('with nobody lit the first panel starts at the edge', (
    tester,
  ) async {
    await pumpFb(tester, (_) => const _Home());
    expect(middleOf(tester, 'Ayşe'), lessThan(60));
    await pumpFb(tester, (_) => const _Home(count: 6), look: Look.ar);
    expect(middleOf(tester, 'Ayşe'), greaterThan(300));
  });

  testWidgets('it stays where it was when the light goes out', (tester) async {
    await pumpFb(tester, (_) => const _Home());
    home(tester).show(who: 'Can');
    await tester.pumpAndSettle();
    home(tester).show();
    await tester.pumpAndSettle();
    expect(middleOf(tester, 'Can'), moreOrLessEquals(180, epsilon: 0.5));
    // The first one was in the middle: now the cloth begins at the edge again.
    home(tester).show(who: 'Ayşe');
    await tester.pumpAndSettle();
    home(tester).show();
    await tester.pumpAndSettle();
    expect(middleOf(tester, 'Ayşe'), lessThan(60));
  });

  testWidgets('a finger turns it, but not beyond the family', (tester) async {
    await pumpFb(tester, (_) => const _Home());
    final before = middleOf(tester, 'Ayşe');
    await tester.drag(find.byType(FbCanopy), const Offset(200, 0));
    await tester.pumpAndSettle();
    expect(middleOf(tester, 'Ayşe'), before);
    await tester.fling(find.byType(FbCanopy), const Offset(-600, 0), 4000);
    await tester.pumpAndSettle();
    expect(tester.getRect(find.byIcon(FbIcons.plus)).right, lessThan(360));
    // Everybody can still be tapped, and comes to the middle.
    await tester.tap(find.text('Kemal'));
    await tester.pumpAndSettle();
    expect(home(tester).lit, 'Kemal');
    expect(middleOf(tester, 'Kemal'), moreOrLessEquals(180, epsilon: 0.5));
  });

  testWidgets('somebody new does not move the lit one', (tester) async {
    await pumpFb(tester, (_) => const _Home(count: 4));
    home(tester).show(who: 'Mehmet');
    await tester.pumpAndSettle();
    home(tester).show(who: 'Mehmet', people: 5);
    await tester.pumpAndSettle();
    expect(middleOf(tester, 'Mehmet'), moreOrLessEquals(180, epsilon: 0.5));
  });

  testWidgets('few people share the width', (tester) async {
    await pumpFb(tester, (_) => const _Home(count: 1));
    expect(middleOf(tester, 'Ayşe'), moreOrLessEquals(90, epsilon: 8));
    await pumpFb(tester, (_) => const _Home(count: 1, invite: false));
    await tester.pumpAndSettle();
    expect(middleOf(tester, 'Ayşe'), moreOrLessEquals(180, epsilon: 0.5));
  });

  testWidgets('is one group of buttons for a screen reader', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpFb(tester, (_) => const _Home());
    home(tester).show(who: 'Ayşe');
    await tester.pumpAndSettle();
    expect(
      tester.getSemantics(find.bySemanticsLabel('Ayşe')),
      matchesSemantics(
        label: 'Ayşe',
        isButton: true,
        hasSelectedState: true,
        isSelected: true,
        hasTapAction: true,
      ),
    );
    semantics.dispose();
  });
}
