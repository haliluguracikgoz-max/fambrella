import 'dart:math' as math;

import 'package:flutter/foundation.dart';

/// Where the sheet can rest.
enum SheetLevel { low, middle, high }

/// How high the sheet of home stands at each [SheetLevel], in pixels. It is never higher
/// than what it has to say, so two of them or all three may be the same.
@immutable
class SheetSteps {
  const SheetSteps({
    required this.low,
    required this.middle,
    required this.high,
  });

  /// [screen] is the height of the page, [room] what is left below the umbrella,
  /// [content] everything the sheet has to say. In the middle it takes [part] of the page,
  /// or only [rest] where that already holds what matters, but always as much as [answers]
  /// needs: what is asked of somebody has its buttons in sight. At the lowest its [title]
  /// is still there, or a row and a half of a list.
  factory SheetSteps.of({
    required double screen,
    required double room,
    required double content,
    required double part,
    double rest = double.infinity,
    double answers = 0,
    double? title,
  }) {
    final high = math.min(content, room);
    final half = math.min(
      high,
      math.max(answers, math.min(screen * part, rest)),
    );
    // Nobody pulls for a few pixels more.
    final middle = high - half < 48 ? high : half;
    return SheetSteps(
      low: math.min(title ?? listAtLeast, middle),
      middle: middle,
      high: high,
    );
  }

  /// A row and a half of a list.
  static const listAtLeast = 112.0;

  final double low;
  final double middle;
  final double high;

  double operator [](SheetLevel level) => switch (level) {
    SheetLevel.low => low,
    SheetLevel.middle => middle,
    SheetLevel.high => high,
  };

  /// The level of a sheet that rests at [height], or null on the way. Where several are
  /// the same it stays the [present] one.
  SheetLevel? at(double height, {required SheetLevel present}) => [
    present,
    SheetLevel.middle,
    SheetLevel.high,
    SheetLevel.low,
  ].where((level) => (this[level] - height).abs() < 1).firstOrNull;

  SheetLevel nearest(double height) => SheetLevel.values.reduce(
    (a, b) => (this[a] - height).abs() < (this[b] - height).abs() ? a : b,
  );

  @override
  bool operator ==(Object other) =>
      other is SheetSteps &&
      other.low == low &&
      other.middle == middle &&
      other.high == high;

  @override
  int get hashCode => Object.hash(low, middle, high);
}
