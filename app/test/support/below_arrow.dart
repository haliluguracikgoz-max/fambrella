import 'package:flutter/widgets.dart';

import 'app.dart';

/// A sheet on a map that is pulled up as far as it goes ends 8 below the round arrow.
void expectBelowArrow(WidgetTester tester) {
  final arrow = find.descendant(
    of: find.byType(FbMapPage),
    matching: find.byIcon(FbIcons.arrowLeft),
  );
  final button = find.ancestor(of: arrow, matching: find.byType(FbIconButton));
  final sheet = find.descendant(
    of: find.byType(FbMapSheet),
    matching: find.byType(CustomScrollView),
  );
  expect(
    tester.getTopLeft(sheet).dy - tester.getBottomLeft(button).dy,
    closeTo(8, 0.5),
  );
}
