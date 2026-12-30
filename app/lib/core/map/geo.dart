import 'dart:math' as math;

import 'package:flutter/foundation.dart';

/// A point on the earth.
@immutable
class GeoPoint {
  const GeoPoint(this.lat, this.lng);

  final double lat;
  final double lng;

  /// Metres along the surface.
  double distanceTo(GeoPoint other) {
    const earth = 6371008.8;
    final dLat = _rad(other.lat - lat);
    final dLng = _rad(other.lng - lng);
    final a =
        math.pow(math.sin(dLat / 2), 2) +
        math.cos(_rad(lat)) *
            math.cos(_rad(other.lat)) *
            math.pow(math.sin(dLng / 2), 2);
    return 2 * earth * math.asin(math.min(1, math.sqrt(a)));
  }

  /// The point [metres] away in the direction [bearing] (0 is north, clockwise).
  GeoPoint offset(double metres, double bearing) {
    final dLat = metres * math.cos(_rad(bearing)) / 111320;
    final dLng =
        metres *
        math.sin(_rad(bearing)) /
        (111320 * math.max(0.01, math.cos(_rad(lat))));
    return GeoPoint(lat + dLat, lng + dLng);
  }

  static double _rad(double degrees) => degrees * math.pi / 180;

  @override
  bool operator ==(Object other) =>
      other is GeoPoint && other.lat == lat && other.lng == lng;

  @override
  int get hashCode => Object.hash(lat, lng);

  /// Leaves out the position, so that it cannot end up in a log.
  @override
  String toString() => 'GeoPoint';
}

@immutable
class GeoBounds {
  const GeoBounds(this.south, this.west, this.north, this.east);

  factory GeoBounds.of(Iterable<GeoPoint> points) {
    var (south, west, north, east) = (90.0, 180.0, -90.0, -180.0);
    for (final p in points) {
      south = math.min(south, p.lat);
      north = math.max(north, p.lat);
      west = math.min(west, p.lng);
      east = math.max(east, p.lng);
    }
    return GeoBounds(south, west, north, east);
  }

  final double south;
  final double west;
  final double north;
  final double east;

  /// In the middle on the map, where a degree is larger the further north it is.
  GeoPoint get center => GeoPoint(
    Mercator.lat((Mercator.y(south) + Mercator.y(north)) / 2),
    (west + east) / 2,
  );
}

/// Web Mercator with the zoom levels of MapLibre: at zoom 0 the world is 512 wide.
abstract final class Mercator {
  static double worldSize(double zoom) => 512 * math.pow(2, zoom).toDouble();

  static double x(double lng) => (lng + 180) / 360;

  static double y(double lat) {
    final sin = math.sin(lat.clamp(-85.05, 85.05) * math.pi / 180);
    return 0.5 - math.log((1 + sin) / (1 - sin)) / (4 * math.pi);
  }

  static double lng(double x) => x * 360 - 180;

  static double lat(double y) =>
      math.atan(_sinh(math.pi * (1 - 2 * y))) * 180 / math.pi;

  static double _sinh(double v) => (math.exp(v) - math.exp(-v)) / 2;

  static double metresPerPixel(double lat, double zoom) =>
      40075016.686 * math.cos(lat * math.pi / 180) / worldSize(zoom);

  /// The zoom at which [bounds] fill a box of [width] by [height].
  static double zoomFor(GeoBounds bounds, double width, double height) {
    final w = math.max(1e-9, x(bounds.east) - x(bounds.west));
    final h = math.max(1e-9, y(bounds.south) - y(bounds.north));
    final fit = math.min(width / (512 * w), height / (512 * h));
    return math.log(fit) / math.ln2;
  }
}
