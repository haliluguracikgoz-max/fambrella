import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Fails when a panel over a map hides one of its own filled buttons: whatever has to be
/// answered stays in sight, however large the text is.
///
/// Runs after every picture. A picture of a panel that was scrolled or pulled down on
/// purpose says so with [except], the label of the button.
void expectAnswersInSight(
  WidgetTester tester, {
  Set<String> except = const {},
}) {
  final buttons = find.descendant(
    of: find.byType(FbMapSheet),
    matching: find.byWidgetPredicate(
      (widget) =>
          widget is FbButton &&
          widget.isFilled &&
          !except.contains(widget.label),
    ),
  );
  final hidden = <String>[];
  for (final element in buttons.evaluate()) {
    final box = element.renderObject! as RenderBox;
    final area = MatrixUtils.transformRect(
      box.getTransformTo(null),
      Offset.zero & box.size,
    );
    final below = area.bottom - _lowerEdgeOf(element);
    if (below > 0.5) {
      hidden.add(
        '"${(element.widget as FbButton).label}" by ${below.ceil()} of '
        '${area.height.round()}',
      );
    }
  }
  if (hidden.isEmpty) return;
  fail(
    'The panel does not open as far as its buttons. Out of sight:\n'
    '${hidden.join('\n')}',
  );
}

/// Where the page ends for the finger: above the bar with the tabs, if there is one.
double _lowerEdgeOf(Element element) {
  final sheet = element.findAncestorWidgetOfExactType<FbMapSheet>()!;
  final box = find.byWidget(sheet).evaluate().single;
  final media = MediaQuery.of(box);
  final page = box.renderObject! as RenderBox;
  return page.localToGlobal(page.size.bottomLeft(Offset.zero)).dy -
      media.padding.bottom;
}
