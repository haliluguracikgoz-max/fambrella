import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/widgets.dart';

/// Draws the marker of a person: the avatar in a white ring with a small tail whose tip
/// is the position. The same drawing is used by the drawn map and as an image for
/// MapLibre.
@immutable
class PersonMarkerPainter {
  const PersonMarkerPainter({
    required this.name,
    required this.colorIndex,
    required this.state,
    required this.isLit,
    required this.colors,
    this.photo,
  });

  final String name;
  final int colorIndex;
  final FbPersonState state;
  final bool isLit;
  final FbColors colors;
  final ui.Image? photo;

  static const _ring = 3.0;
  static const _tail = 8.0;

  /// Space for the shadow around it.
  static const _margin = 10.0;

  double get _avatar => isLit ? 46 : 38;
  double get _radius => _avatar / 2 + _ring;

  Size get size =>
      Size(2 * (_radius + _margin), 2 * _radius + _tail + 2 * _margin);

  /// Where the tip of the tail is.
  Offset get tip => Offset(size.width / 2, _margin + 2 * _radius + _tail);

  void paint(Canvas canvas) {
    final center = Offset(size.width / 2, _margin + _radius);
    final emergency = state == FbPersonState.sos;
    final ring = emergency
        ? colors.sos
        : isLit
        ? colors.sun
        : const Color(0xFFFFFFFF);

    // The circle and the tail are one shape, with soft shoulders.
    const spread = 0.42;
    final circle = Path()
      ..addOval(Rect.fromCircle(center: center, radius: _radius));
    final reach = Offset(math.sin(spread), math.cos(spread)) * _radius;
    final (x, y) = (center.dx, tip.dy);
    final tail = Path()
      ..moveTo(x - reach.dx, center.dy + reach.dy)
      ..quadraticBezierTo(x - 3, y - 4, x - 1.4, y - 1)
      ..quadraticBezierTo(x, y + 0.6, x + 1.4, y - 1)
      ..quadraticBezierTo(x + 3, y - 4, x + reach.dx, center.dy + reach.dy)
      ..close();
    final outline = Path.combine(PathOperation.union, circle, tail);

    canvas
      ..drawPath(
        outline.shift(const Offset(0, 2)),
        Paint()
          ..color = const Color(0x33141E33)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      )
      ..drawPath(outline, Paint()..color = ring);

    final face = Rect.fromCircle(center: center, radius: _avatar / 2);
    final strength = state.dimmed ? 0.55 : 1.0;
    final base = colors.isDark ? colors.card : const Color(0xFFFFFFFF);
    canvas.drawOval(
      face,
      Paint()..color = Color.lerp(base, colors.tint(colorIndex), strength)!,
    );
    final photo = this.photo;
    if (photo != null) {
      final side = math.min(photo.width, photo.height).toDouble();
      canvas
        ..save()
        ..clipPath(Path()..addOval(face))
        ..drawImageRect(
          photo,
          Rect.fromCenter(
            center: Offset(photo.width / 2, photo.height / 2),
            width: side,
            height: side,
          ),
          face,
          Paint()
            ..filterQuality = FilterQuality.medium
            ..color = Color.fromRGBO(0, 0, 0, strength),
        )
        ..restore();
      return;
    }
    final text = TextPainter(
      text: TextSpan(
        text: FbAvatar.initial(name),
        style: TextStyle(
          fontFamily: FbType.family,
          fontFamilyFallback: FbType.fallback,
          fontWeight: FontWeight.w600,
          fontSize: _avatar * 0.42,
          height: 1,
          color: state.dimmed && colors.isDark
              ? colors.ink
              : FbColors.inkOnTint,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    text.paint(canvas, center - Offset(text.width / 2, text.height / 2));
  }

  @override
  bool operator ==(Object other) =>
      other is PersonMarkerPainter &&
      other.name == name &&
      other.colorIndex == colorIndex &&
      other.state == state &&
      other.isLit == isLit &&
      other.colors == colors &&
      other.photo == photo;

  @override
  int get hashCode =>
      Object.hash(name, colorIndex, state, isLit, colors, photo);
}

/// A round sign with an icon: a place, the goal of a trip.
@immutable
class SignMarkerPainter {
  const SignMarkerPainter({
    required this.icon,
    required this.fill,
    required this.foreground,
    this.diameter = 28,
  });

  final IconData icon;
  final Color fill;
  final Color foreground;
  final double diameter;

  static const _margin = 6.0;

  Size get size => Size.square(diameter + 2 * _margin);

  void paint(Canvas canvas) {
    final center = size.center(Offset.zero);
    canvas
      ..drawCircle(
        center.translate(0, 1.5),
        diameter / 2,
        Paint()
          ..color = const Color(0x29141E33)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
      )
      ..drawCircle(center, diameter / 2, Paint()..color = fill);
    final glyph = TextPainter(
      text: TextSpan(
        text: String.fromCharCode(icon.codePoint),
        style: TextStyle(
          fontFamily: icon.fontFamily,
          package: icon.fontPackage,
          fontSize: diameter * 0.6,
          height: 1,
          color: foreground,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    glyph.paint(canvas, center - Offset(glyph.width / 2, glyph.height / 2));
  }
}
