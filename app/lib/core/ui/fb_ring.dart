import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// A ring that shows how much is left or done, with something in the middle: the time
/// of a running timer, the remaining tablets.
class FbRing extends StatelessWidget {
  const FbRing({
    required this.value,
    this.size = 220,
    this.width = 10,
    this.color,
    this.child,
    super.key,
  });

  /// From 0 to 1.
  final double value;
  final double size;
  final double width;

  /// Usually `sun`, the one accent of the screen.
  final Color? color;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox.square(
      dimension: size,
      child: TweenAnimationBuilder<double>(
        tween: Tween(end: value.clamp(0, 1)),
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        builder: (context, value, child) => CustomPaint(
          painter: _RingPainter(
            value: value,
            width: width,
            color: color ?? c.sun,
            track: c.line,
            rtl: Directionality.of(context) == TextDirection.rtl,
          ),
          child: child,
        ),
        child: Center(child: child),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter({
    required this.value,
    required this.width,
    required this.color,
    required this.track,
    required this.rtl,
  });

  final double value;
  final double width;
  final Color color;
  final Color track;
  final bool rtl;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = (Offset.zero & size).deflate(width / 2);
    final brush = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = width;
    canvas.drawOval(rect, brush..color = track);
    if (value <= 0) return;
    canvas.drawArc(
      rect,
      -math.pi / 2,
      (rtl ? -2 : 2) * math.pi * value,
      false,
      brush..color = color,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) =>
      old.value != value || old.color != color || old.track != track;
}
