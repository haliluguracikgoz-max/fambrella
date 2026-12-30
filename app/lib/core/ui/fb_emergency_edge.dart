import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// Lights the edge of the screen during an emergency, slower than once a second.
/// Lies above everything and lets every touch through. With reduced motion it stays lit.
class FbEmergencyEdge extends StatefulWidget {
  const FbEmergencyEdge({super.key});

  @override
  State<FbEmergencyEdge> createState() => _FbEmergencyEdgeState();
}

class _FbEmergencyEdgeState extends State<FbEmergencyEdge>
    with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 700),
    value: 1,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (context.reduceMotion) {
      _pulse
        ..stop()
        ..value = 1;
    } else if (!_pulse.isAnimating) {
      _pulse.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: ExcludeSemantics(
      child: CustomPaint(
        size: Size.infinite,
        painter: _EdgePainter(
          _pulse,
          context.colors.sos,
          // The corners of the screen are round where there is a cut-out or a bar.
          MediaQuery.viewPaddingOf(context).top > 24 ? 40 : 12,
        ),
      ),
    ),
  );
}

class _EdgePainter extends CustomPainter {
  _EdgePainter(this.pulse, this.color, this.radius) : super(repaint: pulse);

  final Animation<double> pulse;
  final Color color;
  final double radius;

  static const _width = 7.0;

  @override
  void paint(Canvas canvas, Size size) {
    final strength = 0.3 + 0.7 * (1 - math.cos(pulse.value * math.pi)) / 2;
    final outer = Path()..addRect(Offset.zero & size);
    final inner = Path()
      ..addRRect(
        RRect.fromRectAndRadius(
          (Offset.zero & size).deflate(_width),
          Radius.circular(radius),
        ),
      );
    canvas.drawPath(
      Path.combine(PathOperation.difference, outer, inner),
      Paint()..color = color.withValues(alpha: strength),
    );
  }

  @override
  bool shouldRepaint(_EdgePainter old) =>
      old.color != color || old.radius != radius;
}
