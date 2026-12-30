import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

/// The umbrella of the logo as wide as the phone: what later hangs above the family map,
/// large and still without people. It opens once, then its lit panel sinks into place.
class WelcomeUmbrella extends StatefulWidget {
  const WelcomeUmbrella({super.key});

  @override
  State<WelcomeUmbrella> createState() => _WelcomeUmbrellaState();
}

class _WelcomeUmbrellaState extends State<WelcomeUmbrella>
    with TickerProviderStateMixin {
  late final _opening = AnimationController(
    vsync: this,
    duration: FbMotion.open,
  );
  late final _drop = AnimationController.unbounded(vsync: this);
  Timer? _open;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_opening.isAnimating || _opening.isCompleted) return;
    if (context.reduceMotion) {
      _opening.value = 1;
      _drop.value = 1;
      return;
    }
    _opening.forward();
    _open = Timer(FbMotion.open * 0.7, () {
      _drop.animateWith(SpringSimulation(FbMotion.spring, 0, 1, 0));
    });
  }

  @override
  void dispose() {
    _open?.cancel();
    _opening.dispose();
    _drop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _UmbrellaPainter(
      opening: _opening,
      drop: _drop,
      colors: context.colors,
      rtl: Directionality.of(context) == TextDirection.rtl,
    ),
    size: Size.infinite,
  );
}

class _UmbrellaPainter extends CustomPainter {
  _UmbrellaPainter({
    required this.opening,
    required this.drop,
    required this.colors,
    required this.rtl,
  }) : super(repaint: Listenable.merge([opening, drop]));

  final Animation<double> opening;
  final Animation<double> drop;
  final FbColors colors;
  final bool rtl;

  /// How far the lit panel comes down.
  static const _sink = 12.0;

  /// The tips are a little round, like cloth.
  static const _softness = 3.0;

  @override
  void paint(Canvas canvas, Size size) {
    final open = Curves.easeOutCubic.transform(opening.value);
    final middle = size.width / 2;
    // The middle panel and one neighbour fill the phone, the rest goes on beyond it.
    final panel = (size.width * 0.38).clamp(120.0, 220.0);
    final depth = panel * 0.17 * open;
    final rim =
        (size.height - _sink - _softness) * (0.5 + 0.5 * open) - panel * 0.17;
    final spread = 0.35 + 0.65 * open;

    // The seams come from one point above the phone and bend outwards like the ribs.
    final top = -size.height * 0.5;
    double tipX(int seam) => middle + (seam - 0.5) * panel * spread;
    double tipY(int seam) {
      final away = (tipX(seam) - middle) / panel;
      return rim + panel * 0.17 - away * away * panel * 0.035;
    }

    Offset rib(int seam, double t) {
      final end = Offset(tipX(seam), tipY(seam));
      return Offset(
        middle + (end.dx - middle) * math.sin(t * math.pi / 2),
        end.dy - (end.dy - top) * math.cos(t * math.pi / 2),
      );
    }

    Path cloth(int index, double sink) {
      const steps = 24;
      final path = Path()..moveTo(rib(index, 0).dx, rib(index, 0).dy);
      for (var i = 1; i <= steps; i++) {
        final p = rib(index, i / steps);
        path.lineTo(p.dx, p.dy);
      }
      final from = rib(index, 1).translate(0, sink);
      final to = rib(index + 1, 1).translate(0, sink);
      path.lineTo(from.dx, from.dy);
      final half = (to - from).distance / 2;
      if (depth > 0.5) {
        path.arcToPoint(
          to,
          radius: Radius.circular((half * half + depth * depth) / (2 * depth)),
        );
      } else {
        path.lineTo(to.dx, to.dy);
      }
      for (var i = steps; i >= 0; i--) {
        final p = rib(index + 1, i / steps);
        path.lineTo(p.dx, p.dy);
      }
      return path..close();
    }

    canvas.clipRect(Offset.zero & size);
    if (rtl) {
      canvas
        ..translate(size.width, 0)
        ..scale(-1, 1);
    }

    final count = (size.width / panel).ceil() + 2;
    final ink = Path();
    for (var i = -count; i <= count; i++) {
      ink.addPath(cloth(i, 0), Offset.zero);
    }
    _draw(canvas, ink, colors.canopy);

    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = colors.onCanopy.withValues(alpha: 0.16 * open);
    for (var i = -count; i <= count; i++) {
      final seam = Path()..moveTo(rib(i, 0).dx, rib(i, 0).dy);
      for (var t = 1; t <= 24; t++) {
        final p = rib(i, t / 24);
        seam.lineTo(p.dx, p.dy);
      }
      canvas.drawPath(seam, line);
    }

    // As in the logo, the lit one is next to the middle.
    _draw(canvas, cloth(1, _sink * drop.value), colors.sun);
  }

  void _draw(Canvas canvas, Path path, Color color) => canvas
    ..drawPath(path, Paint()..color = color)
    ..drawPath(
      path,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = _softness
        ..strokeJoin = StrokeJoin.round,
    );

  @override
  bool shouldRepaint(_UmbrellaPainter old) =>
      old.colors != colors || old.rtl != rtl;
}
