import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';

/// How large a place can be, and how close the map has to look at it.
abstract final class PlaceSize {
  /// Metres from the middle to the edge.
  static const steps = <double>[100, 150, 200, 250, 300, 400, 500, 750, 1000];
  static const usual = 150.0;

  /// Where a size lies on the slider, from 0 to 1. Evenly by ratio: from 100 to 200 is as
  /// far as from 500 to 1000.
  static double positionOf(double metres) =>
      math.log(metres / steps.first) / math.log(steps.last / steps.first);

  /// The nearest step to a finger at [position].
  static double stepAt(double position) => steps.reduce(
    (a, b) =>
        (positionOf(b) - position).abs() < (positionOf(a) - position).abs()
        ? b
        : a,
  );

  /// The step after or before [metres], for whoever changes it without seeing it.
  static double beside(double metres, {required bool larger}) {
    final next = steps.indexOf(stepAt(positionOf(metres))) + (larger ? 1 : -1);
    return steps[next.clamp(0, steps.length - 1)];
  }

  // On the screen, in pixels from the middle to the edge.

  /// At first.
  static const radius = 75.0;

  /// When the size changes, the map comes closer or goes away so that the ring stays
  /// between these two.
  static const _least = 60.0;
  static const _most = 110.0;

  /// Smaller than this, nobody can say that the place is right here.
  static const _tooSmall = 24.0;

  static double pixels(double metres, double lat, double zoom) =>
      metres / Mercator.metresPerPixel(lat, zoom);

  /// The zoom at which [metres] are [pixels] long.
  static double zoomFor(double metres, double lat, {double pixels = radius}) =>
      math.log(Mercator.metresPerPixel(lat, 0) * pixels / metres) / math.ln2;

  /// The zoom for a new size, or null when the map can stay as it is.
  static double? zoomAfter(double metres, double lat, double zoom) =>
      switch (pixels(metres, lat, zoom)) {
        < _least => zoomFor(metres, lat, pixels: _least),
        > _most => zoomFor(metres, lat, pixels: _most),
        _ => null,
      };

  static bool isTooFarAway(double metres, double lat, double zoom) =>
      pixels(metres, lat, zoom) < _tooSmall;
}
