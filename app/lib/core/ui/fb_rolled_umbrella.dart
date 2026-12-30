import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// The umbrella rolled up: only its edge hangs below the clock. Fambrella is off.
class FbRolledUmbrella extends StatelessWidget {
  const FbRolledUmbrella({super.key});

  static const _depth = 12.0;

  /// Where a page begins that has it at its upper edge.
  static double below(BuildContext context) =>
      MediaQuery.paddingOf(context).top + 32;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SizedBox(
      width: double.infinity,
      height: MediaQuery.paddingOf(context).top + 2 * _depth,
      child: CustomPaint(painter: _Edge(context.colors)),
    ),
  );
}

class _Edge extends CustomPainter {
  const _Edge(this.colors);

  final FbColors colors;

  /// About as wide as a finger, and never cut off at the side.
  static const _panel = 72.0;

  @override
  void paint(Canvas canvas, Size size) {
    const depth = FbRolledUmbrella._depth;
    final count = math.max(3, (size.width / _panel).round());
    final width = size.width / count;
    final radius = Radius.circular(
      (width * width / 4 + depth * depth) / (2 * depth),
    );
    final path = Path()
      ..moveTo(0, -4)
      ..lineTo(0, size.height);
    for (var i = 1; i <= count; i++) {
      path.arcToPoint(Offset(i * width, size.height), radius: radius);
    }
    path
      ..lineTo(size.width, -4)
      ..close();
    canvas
      ..drawPath(
        path.shift(const Offset(0, 6)),
        Paint()
          ..color = colors.shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12),
      )
      ..drawPath(path, Paint()..color = colors.canopy)
      // The tips are a little round, like cloth.
      ..drawPath(
        path,
        Paint()
          ..color = colors.canopy
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.5
          ..strokeJoin = StrokeJoin.round,
      );
  }

  @override
  bool shouldRepaint(_Edge old) => old.colors != colors;

  /// Only to look at.
  @override
  bool hitTest(Offset position) => false;
}
