import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  /// A family of [count], called A, B, C …, in which [states] know something.
  List<FbShelterPerson> family(
    int count, [
    Map<String, FbPersonState> states = const {},
  ]) => [
    for (var i = 0; i < count; i++)
      FbShelterPerson(
        id: String.fromCharCode(65 + i),
        name: String.fromCharCode(65 + i),
        colorIndex: i,
        state: states[String.fromCharCode(65 + i)] ?? FbPersonState.waiting,
      ),
  ];

  late ValueNotifier<List<FbShelterPerson>> people;
  final touched = <String>[];
  var more = 0;

  Future<void> show(
    WidgetTester tester,
    List<FbShelterPerson> now, {
    Look look = Look.tr,
  }) async {
    people = ValueNotifier(now);
    addTearDown(people.dispose);
    touched.clear();
    more = 0;
    await pumpFb(
      tester,
      (_) => Center(
        child: ValueListenableBuilder(
          valueListenable: people,
          builder: (_, now, _) => FbShelter(
            people: now,
            onTap: (person) => touched.add(person.id),
            onMore: () => more++,
            child: const SizedBox.square(dimension: FbShelter.size),
          ),
        ),
      ),
      look: look,
    );
  }

  Future<void> change(WidgetTester tester, List<FbShelterPerson> now) async {
    people.value = now;
    await tester.pumpAndSettle();
  }

  Finder face(String id) => find.byKey(ValueKey(id));
  Offset middle(WidgetTester tester, String id) => tester.getCenter(
    find.descendant(of: face(id), matching: find.byType(FbAvatar)),
  );

  /// Who has a face, from the start of the arc to its end.
  List<String> seats(WidgetTester tester) =>
      [
          for (var i = 0; i < 26; i++) String.fromCharCode(65 + i),
        ].where((id) => face(id).evaluate().isNotEmpty).toList()
        ..sort((a, b) => middle(tester, a).dx.compareTo(middle(tester, b).dx));

  testWidgets('nine people all have a face', (tester) async {
    await show(tester, family(9));
    expect(seats(tester).join(), 'ABCDEFGHI');
    expect(find.byType(FbMoreFaces), findsNothing);
  });

  testWidgets('of eleven the last circle stands for three', (tester) async {
    await show(tester, family(11));
    expect(seats(tester).join(), 'ABCDEFGH');
    expect(tester.widget<FbMoreFaces>(find.byType(FbMoreFaces)).count, 3);
    await tester.tap(find.byType(FbMoreFaces));
    expect(more, 1);
  });

  testWidgets('whoever answers from behind it gets a face', (tester) async {
    await show(tester, family(11));
    await change(tester, family(11, {'K': FbPersonState.coming}));
    // In place of the last one who has not answered. Nobody else moves up.
    expect(seats(tester).join(), 'ABCDEFGK');
    await change(
      tester,
      family(11, {'K': FbPersonState.coming, 'J': FbPersonState.seen}),
    );
    expect(seats(tester).join(), 'ABCDEFJK');
  });

  testWidgets('nobody who has answered loses the face again', (tester) async {
    final states = {
      for (final id in 'ABCDEFGH'.split('')) id: FbPersonState.seen,
    };
    await show(tester, family(11, states));
    await change(tester, family(11, {...states, 'K': FbPersonState.coming}));
    expect(seats(tester).join(), 'ABCDEFGH');
  });

  testWidgets('whoever is coming leans on the disc', (tester) async {
    await show(tester, family(5));
    final before = middle(tester, 'C');
    await change(tester, family(5, {'C': FbPersonState.coming}));
    expect(middle(tester, 'C').dy, greaterThan(before.dy));
    expect(middle(tester, 'C').dx, moreOrLessEquals(before.dx));
  });

  testWidgets('a finger beside a small face still means it', (tester) async {
    await show(tester, family(3));
    await tester.tapAt(middle(tester, 'B') - const Offset(0, 23));
    expect(touched, ['B']);
  });

  testWidgets('in Arabic the first one stands on the right', (tester) async {
    await show(tester, family(4), look: Look.ar);
    expect(seats(tester).join(), 'DCBA');
  });
}
