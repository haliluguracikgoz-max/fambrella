import 'dart:ui' as ui;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The ring of a place in its real size with the pin on its middle, drawn over the map.
/// Both stand still while the map moves below them.
class PlaceMark extends CustomPainter {
  PlaceMark({
    required this.colors,
    required this.icon,
    required this.middle,
    required this.radius,
    required this.lift,
    required this.isFlying,
    super.repaint,
  });

  final FbColors colors;
  final IconData icon;

  /// What the tip of the pin points at.
  final Offset middle;

  /// Of the ring. Null when only a point is chosen.
  final double? Function() radius;

  /// 1 while the map moves, 0 when the pin stands. It may swing a little beyond.
  final Animation<double> lift;

  /// It is still on its way here, see [RingFlight].
  final bool Function() isFlying;

  static const _lift = 8.0;

  @override
  void paint(Canvas canvas, Size size) {
    if (isFlying()) return;
    final up = lift.value;
    final isUp = up.clamp(0.0, 1.0);
    if (radius() case final radius?) {
      _ring(
        canvas,
        middle,
        radius,
        fill: _inside(colors),
        line: colors.ink,
        width: 1.5,
        strength: 1 - 0.5 * isUp,
      );
    }
    // Where the pin will land.
    canvas.drawOval(
      Rect.fromCenter(center: middle, width: 7, height: 3.5),
      Paint()..color = colors.ink.withValues(alpha: 0.4 * isUp),
    );
    final head = middle.translate(0, -_lift * up - _reach);
    _pin(canvas, head, colors);
    _sign(canvas, head, icon, _signSize, colors.ink);
  }

  @override
  bool shouldRepaint(PlaceMark old) =>
      old.colors != colors || old.icon != icon || old.middle != middle;
}

/// Where the ring stood on the page before.
@immutable
class RingStart {
  const RingStart({
    required this.box,
    required this.word,
    required this.wordScale,
  });

  final Rect box;
  final String word;

  /// Large words stop growing where they fill the ring.
  final double wordScale;

  static const icon = 32.0;
  static const gap = 8.0;
}

/// The ring of the first choice flies onto the map and becomes the size of the place,
/// and its sign becomes the pin.
class RingFlight extends CustomPainter {
  RingFlight({
    required this.colors,
    required this.type,
    required this.icon,
    required this.start,
    required this.goal,
    required this.way,
  }) : super(repaint: way);

  final FbColors colors;
  final FbType type;
  final IconData icon;
  final RingStart start;

  /// Middle and radius on the map.
  final (Offset, double) Function() goal;

  /// From the page before (0) to the map (1).
  final Animation<double> way;

  @override
  void paint(Canvas canvas, Size size) {
    final t = way.value;
    if (t >= 1) return;
    final (middle, radius) = goal();
    final at = Offset.lerp(start.box.center, middle, t)!;
    _ring(
      canvas,
      at,
      ui.lerpDouble(start.box.width / 2, radius, t)!,
      fill: Color.lerp(colors.card, _inside(colors), t)!,
      line: Color.lerp(colors.line, colors.ink, t)!,
      width: ui.lerpDouble(1, 1.5, t)!,
    );

    // Sign and word stand together in the middle of the ring. The word stays behind.
    final wordGone = Curves.easeOut.transform((t / 0.35).clamp(0, 1));
    final word = TextPainter(
      text: TextSpan(
        text: start.word,
        style: type.heading.tinted(colors.ink.withValues(alpha: 1 - wordGone)),
      ),
      textDirection: TextDirection.ltr,
      textScaler: TextScaler.linear(start.wordScale),
    )..layout();
    word.paint(
      canvas,
      at.translate(
        -word.width / 2,
        (RingStart.icon + RingStart.gap - word.height) / 2,
      ),
    );

    final signFrom = -(RingStart.gap + word.height) / 2;
    final head = at.translate(0, ui.lerpDouble(signFrom, -_reach, t)!);
    final grown = Curves.easeOut.transform(((t - 0.3) / 0.7).clamp(0, 1));
    canvas
      ..save()
      ..translate(head.dx, head.dy)
      ..scale(grown);
    _pin(canvas, Offset.zero, colors);
    canvas.restore();
    _sign(
      canvas,
      head,
      icon,
      ui.lerpDouble(RingStart.icon, _signSize, t)!,
      colors.ink,
    );
  }

  @override
  bool shouldRepaint(RingFlight old) =>
      old.colors != colors || old.icon != icon || old.start != start;
}

// The pin looks like the marker of a person who is lit, with a sign instead of a face.

const _head = 28.0;
const _headInside = _head * 18.6 / 22;
const _signSize = 24.0;

/// From the tip to the middle of the head.
const _reach = _head * 30.4 / 22;

/// What lies inside a ring gets a little brighter, as if somebody had switched on a
/// light there.
Color _inside(FbColors colors) => colors.isDark
    ? colors.ink.withValues(alpha: 0.09)
    : Colors.white.withValues(alpha: 0.6);

void _ring(
  Canvas canvas,
  Offset at,
  double radius, {
  required Color fill,
  required Color line,
  required double width,
  double strength = 1,
}) => canvas
  ..drawCircle(
    at,
    radius,
    Paint()..color = fill.withValues(alpha: fill.a * strength),
  )
  ..drawCircle(
    at,
    radius,
    Paint()
      ..color = line.withValues(alpha: line.a * strength)
      ..style = PaintingStyle.stroke
      ..strokeWidth = width,
  );

void _pin(Canvas canvas, Offset head, FbColors colors) {
  const scale = _head / 22;
  final tip = head.translate(0, _reach);
  final outline = Path()
    ..moveTo(tip.dx + 1.3 * scale, tip.dy - 0.7 * scale)
    ..arcToPoint(
      tip.translate(-1.3 * scale, -0.7 * scale),
      radius: const Radius.circular(1.6 * scale),
    )
    ..lineTo(tip.dx - 7.4 * scale, tip.dy - 10.4 * scale)
    ..lineTo(tip.dx + 7.4 * scale, tip.dy - 10.4 * scale)
    ..close()
    ..addOval(Rect.fromCircle(center: head, radius: _head));
  canvas
    ..drawPath(
      outline.shift(const Offset(0, 4)),
      Paint()
        ..color = colors.shadow
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
    )
    ..drawPath(outline, Paint()..color = colors.sun)
    ..drawCircle(head, _headInside, Paint()..color = colors.card);
}

void _sign(Canvas canvas, Offset at, IconData icon, double size, Color color) {
  final painter = TextPainter(
    text: TextSpan(
      text: String.fromCharCode(icon.codePoint),
      style: TextStyle(
        fontFamily: icon.fontFamily,
        package: icon.fontPackage,
        fontSize: size,
        height: 1,
        color: color,
      ),
    ),
    textDirection: TextDirection.ltr,
  )..layout();
  painter.paint(canvas, at - painter.size.center(Offset.zero));
}
