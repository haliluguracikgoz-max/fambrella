import 'dart:math' as math;

import 'package:flutter/material.dart';

/// How a voice sounds, as bars. It runs from left to right in every language, as sound
/// does.
class Waveform extends StatelessWidget {
  const Waveform(
    this.levels, {
    required this.color,
    this.played = 1,
    super.key,
  });

  /// From 0 to 100, one for each bar.
  final List<int> levels;
  final Color color;

  /// Up to this part of it the bars are in full colour, from 0 to 1.
  final double played;

  static const height = 28.0;
  static const _bar = 3.0;
  static const _step = 5.0;

  /// How many bars fit.
  static int barsIn(double width) =>
      math.max(1, ((width + _step - _bar) / _step).floor());

  static double widthOf(int bars) => bars * _step - (_step - _bar);

  @override
  Widget build(BuildContext context) => CustomPaint(
    size: Size(widthOf(levels.length), height),
    painter: _WavePainter(levels: levels, color: color, played: played),
  );
}

class _WavePainter extends CustomPainter {
  const _WavePainter({
    required this.levels,
    required this.color,
    required this.played,
  });

  final List<int> levels;
  final Color color;
  final double played;

  @override
  void paint(Canvas canvas, Size size) {
    final full = Paint()..color = color;
    final faint = Paint()..color = color.withValues(alpha: 0.35 * color.a);
    for (final (i, level) in levels.indexed) {
      final x = i * Waveform._step;
      final height = math.max(Waveform._bar, size.height * level / 100);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(x, (size.height - height) / 2, Waveform._bar, height),
          const Radius.circular(Waveform._bar / 2),
        ),
        (i + 0.5) / levels.length <= played ? full : faint,
      );
    }
  }

  @override
  bool shouldRepaint(_WavePainter old) =>
      old.levels != levels || old.color != color || old.played != played;
}
