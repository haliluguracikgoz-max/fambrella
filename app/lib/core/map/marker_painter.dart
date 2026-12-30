import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

/// The drawing of what stands on one point of the map. The drawn map paints it, MapLibre
/// gets it as an image. Two equal ones are the same image.
@immutable
abstract class MarkerPainter {
  const MarkerPainter();

  /// With the room for the shadow.
  Size get size;

  /// Where in the drawing the position is.
  Offset get anchor;

  void paint(Canvas canvas);

  /// Which part a finger means that is [from] the position. Null when it is too far away.
  int? partAt(Offset from);
}

/// One face, or a sign instead of it, as it stands in a [FacesPainter].
typedef MarkerFace = ({
  /// The first letter, or "+2". Not drawn when there is a photo or an icon.
  String letter,
  ui.Image? photo,
  IconData? icon,
  Color color,

  /// Of the letter or the icon.
  Color ink,
  Color ring,

  /// With the ring.
  double radius,

  /// What we show about this person is not current.
  bool isPale,
});

/// Where the faces of a marker stand, seen from the position.
@immutable
class FaceRow {
  const FaceRow._(this.radii, this.centers, this.bounds);

  /// With [leads] the first face stands exactly on the position, in front of the others,
  /// who look out beside it. Otherwise the position is in the middle of the row.
  factory FaceRow(
    List<double> radii, {
    required bool leads,
    required bool hasTail,
  }) {
    final across = [0.0];
    for (var i = 1; i < radii.length; i++) {
      across.add(across.last + radii[i - 1] + radii[i] - _cover);
    }
    final start = -radii.first;
    final end = across.last + radii.last;
    final shift = leads ? 0.0 : -(start + end) / 2;
    final y = hasTail ? -radii.first * _reach : 0.0;
    final tallest = radii.reduce(math.max);
    return FaceRow._(radii, [
      for (final x in across) Offset(x + shift, y),
    ], Rect.fromLTRB(start + shift, y - tallest, end + shift, y + tallest));
  }

  /// So much two neighbours cover each other.
  static const _cover = 11.0;

  /// From the middle of a face to the tip of its tail, in radii.
  static const _reach = 30.4 / 22;

  final List<double> radii;
  final List<Offset> centers;

  /// All faces, without the tail.
  final Rect bounds;

  /// The space between the nearest faces of two rows whose positions are [at] and
  /// [otherAt]. Negative when they cover each other.
  double gapTo(FaceRow other, Offset at, Offset otherAt) {
    var least = double.infinity;
    for (final (i, a) in centers.indexed) {
      for (final (j, b) in other.centers.indexed) {
        final distance = (at + a - otherAt - b).distance;
        least = math.min(least, distance - radii[i] - other.radii[j]);
      }
    }
    return least;
  }
}

/// A face with a small tail whose tip is the position, or several faces side by side.
class FacesPainter extends MarkerPainter {
  const FacesPainter(
    this.faces, {
    required this.shadow,
    this.leads = false,
    this.hasTail = true,
  });

  final List<MarkerFace> faces;
  final Color shadow;

  /// See [FaceRow].
  final bool leads;

  /// Not for somebody of whom only the area is known.
  final bool hasTail;

  /// The radius of a face with its ring.
  static const plain = 22.0;
  static const lit = 28.0;

  /// The sign for those who do not fit any more: "+2".
  static MarkerFace more(int count) => (
    letter: '+$count',
    photo: null,
    icon: null,
    color: const Color(0xFFE3E7EF),
    ink: FbColors.inkOnTint,
    ring: white,
    radius: plain,
    isPale: false,
  );

  /// The ring of everybody who does not stand out, in both themes.
  static const white = Color(0xFFFFFFFF);

  /// Space for the shadow.
  static const _margin = 14.0;

  FaceRow get _row => FaceRow(
    [for (final face in faces) face.radius],
    leads: leads,
    hasTail: hasTail,
  );

  @override
  Size get size {
    final bounds = _row.bounds;
    return Size(
      bounds.width + 2 * _margin,
      (hasTail ? -bounds.top : bounds.height) + 2 * _margin,
    );
  }

  @override
  Offset get anchor => const Offset(_margin, _margin) - _row.bounds.topLeft;

  @override
  void paint(Canvas canvas) {
    final row = _row;
    final first = faces.first;
    final tail = hasTail ? _tail(first.radius / plain) : Path();
    // Whoever does not lead stands in a common white ring.
    final common = Path();
    if (faces.length > 1) {
      final from = row.centers[leads ? 1 : 0];
      common.addRRect(
        RRect.fromLTRBR(
          from.dx - plain,
          from.dy - plain,
          row.centers.last.dx + plain,
          from.dy + plain,
          const Radius.circular(plain),
        ),
      );
    }
    final outline = Path()
      ..addPath(tail, Offset.zero)
      ..addPath(common, Offset.zero);
    for (final (i, face) in faces.indexed) {
      outline.addOval(
        Rect.fromCircle(center: row.centers[i], radius: face.radius),
      );
    }

    canvas
      ..save()
      ..translate(anchor.dx, anchor.dy)
      ..drawPath(
        outline.shift(const Offset(0, 4)),
        Paint()
          ..color = shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      )
      ..drawPath(common, Paint()..color = white)
      ..drawPath(tail, Paint()..color = first.ring);
    final order = [for (var i = 0; i < faces.length; i++) i];
    for (final i in leads ? order.reversed : order) {
      final face = faces[i];
      // In the common ring a face keeps a narrow gap to its neighbour.
      final isAlone = faces.length == 1 || face.ring != white;
      canvas.drawCircle(
        row.centers[i],
        isAlone ? face.radius : face.radius - 0.5,
        Paint()..color = face.ring,
      );
      _face(canvas, row.centers[i], face);
    }
    canvas.restore();
  }

  /// Down to the position, with a soft tip. Drawn for a face with a radius of 22.
  static Path _tail(double scale) {
    Offset at(double x, double y) => Offset(x, y) * scale;
    final [from, to, start, end] = [
      at(1.3, -0.7),
      at(-1.3, -0.7),
      at(-7.4, -10.4),
      at(7.4, -10.4),
    ];
    return Path()
      ..moveTo(from.dx, from.dy)
      ..arcToPoint(to, radius: Radius.circular(1.6 * scale))
      ..lineTo(start.dx, start.dy)
      ..lineTo(end.dx, end.dy)
      ..close();
  }

  static void _face(Canvas canvas, Offset center, MarkerFace face) {
    final radius = face.radius * (face.radius == lit ? 18.6 : 19) / 22;
    final circle = Rect.fromCircle(center: center, radius: radius);
    // Mixed with white. Mixed with the yellow ring it would turn to mud.
    if (face.isPale) canvas.drawOval(circle, Paint()..color = white);
    final strength = face.isPale ? 0.36 : 1.0;
    canvas.drawOval(
      circle,
      Paint()..color = face.color.withValues(alpha: strength),
    );
    if (face.photo case final photo?) {
      final side = math.min(photo.width, photo.height).toDouble();
      canvas
        ..save()
        ..clipPath(Path()..addOval(circle))
        ..drawImageRect(
          photo,
          Rect.fromCenter(
            center: Offset(photo.width / 2, photo.height / 2),
            width: side,
            height: side,
          ),
          circle,
          Paint()
            ..filterQuality = FilterQuality.medium
            ..color = Color.fromRGBO(0, 0, 0, face.isPale ? 0.5 : 1),
        )
        ..restore();
      return;
    }
    final icon = face.icon;
    if (icon != null) {
      _icon(canvas, center, icon, face.radius * 24 / 28, face.ink);
      return;
    }
    _text(
      canvas,
      center,
      face.letter,
      TextStyle(
        fontFamily: FbType.family,
        fontFamilyFallback: FbType.fallback,
        fontWeight: FontWeight.w600,
        fontSize: face.radius * (face.letter.length > 1 ? 14 : 17) / 22,
        height: 1,
        color: face.ink.withValues(alpha: face.isPale ? 0.56 : 1),
      ),
    );
  }

  /// The number of the face, counted from the first.
  @override
  int? partAt(Offset from) {
    int? nearest;
    var least = double.infinity;
    for (final (i, center) in _row.centers.indexed) {
      final distance = (from - center).distance;
      if (distance > faces[i].radius + 8 || distance >= least) continue;
      least = distance;
      nearest = i;
    }
    return nearest;
  }

  @override
  bool operator ==(Object other) =>
      other is FacesPainter &&
      listEquals(other.faces, faces) &&
      other.shadow == shadow &&
      other.leads == leads &&
      other.hasTail == hasTail;

  @override
  int get hashCode =>
      Object.hash(Object.hashAll(faces), shadow, leads, hasTail);
}

/// A round sign with an icon: a place, the goal of a trip.
class SignPainter extends MarkerPainter {
  const SignPainter({
    required this.icon,
    required this.fill,
    required this.color,
    required this.shadow,
    this.border,
    this.diameter = 28,
  });

  final IconData icon;
  final Color fill;

  /// Of the icon.
  final Color color;
  final Color shadow;

  /// Instead of the shadow.
  final Color? border;
  final double diameter;

  static const _margin = 12.0;

  @override
  Size get size => Size.square(diameter + 2 * _margin);

  @override
  Offset get anchor => size.center(Offset.zero);

  @override
  void paint(Canvas canvas) {
    final border = this.border;
    if (border == null) {
      canvas.drawCircle(
        anchor.translate(0, 2),
        diameter / 2,
        Paint()
          ..color = shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      );
    }
    canvas.drawCircle(anchor, diameter / 2, Paint()..color = fill);
    if (border != null) {
      canvas.drawCircle(
        anchor,
        diameter / 2 - 0.75,
        Paint()
          ..color = border
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5,
      );
    }
    _icon(canvas, anchor, icon, diameter * 0.56, color);
  }

  @override
  int? partAt(Offset from) =>
      from.distance <= math.max(24, diameter / 2) ? 0 : null;

  @override
  bool operator ==(Object other) =>
      other is SignPainter &&
      other.icon == icon &&
      other.fill == fill &&
      other.color == color &&
      other.shadow == shadow &&
      other.border == border &&
      other.diameter == diameter;

  @override
  int get hashCode => Object.hash(icon, fill, color, shadow, border, diameter);
}

/// A small ring at the end of a line.
class DotPainter extends MarkerPainter {
  const DotPainter({required this.fill, required this.color});

  final Color fill;
  final Color color;

  @override
  Size get size => const Size.square(20);

  @override
  Offset get anchor => const Offset(10, 10);

  @override
  void paint(Canvas canvas) => canvas
    ..drawCircle(anchor, 9, Paint()..color = fill)
    ..drawCircle(anchor, 7, Paint()..color = color)
    ..drawCircle(anchor, 4, Paint()..color = fill);

  @override
  int? partAt(Offset from) => null;

  @override
  bool operator ==(Object other) =>
      other is DotPainter && other.fill == fill && other.color == color;

  @override
  int get hashCode => Object.hash(fill, color);
}

void _icon(
  Canvas canvas,
  Offset center,
  IconData icon,
  double size,
  Color color,
) => _text(
  canvas,
  center,
  String.fromCharCode(icon.codePoint),
  TextStyle(
    fontFamily: icon.fontFamily,
    package: icon.fontPackage,
    fontSize: size,
    height: 1,
    color: color,
  ),
);

void _text(Canvas canvas, Offset center, String text, TextStyle style) {
  final painter = TextPainter(
    text: TextSpan(text: text, style: style),
    textDirection: TextDirection.ltr,
  )..layout();
  painter
    ..paint(canvas, center - Offset(painter.width / 2, painter.height / 2))
    ..dispose();
}
