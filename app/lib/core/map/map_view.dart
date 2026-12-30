import 'dart:math' as math;

import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/map_items.dart';
import 'package:flutter/widgets.dart';

/// A camera applied to a size: which point of the earth lies where on the screen. The
/// map looks north and straight down.
@immutable
class MapView {
  const MapView({required this.size, required this.zoom, required this.origin});

  /// [padding] is what covers the map. The camera looks at the middle of the rest.
  factory MapView.of(MapCamera camera, Size size, EdgeInsets padding) {
    final free = padding.deflateRect(Offset.zero & size);
    switch (camera) {
      case MapAt(:final point, :final zoom, :final below):
        return MapView.at(
          point,
          position: free.center.translate(0, below),
          zoom: zoom,
          size: size,
        );
      case MapFit(points: []):
        return MapView.at(
          const GeoPoint(41.02, 29),
          position: free.center,
          zoom: 10,
          size: size,
        );
      case MapFit(:final points, :final maxZoom):
        final bounds = GeoBounds.of(points);
        final room = MapFit.room.deflateRect(free);
        final zoom = Mercator.zoomFor(
          bounds,
          math.max(40, room.width),
          math.max(40, room.height),
        );
        return MapView.at(
          bounds.center,
          position: room.center,
          zoom: zoom.clamp(3.0, maxZoom),
          size: size,
        );
    }
  }

  /// [point] lies at [position].
  factory MapView.at(
    GeoPoint point, {
    required Offset position,
    required double zoom,
    required Size size,
  }) =>
      MapView(size: size, zoom: zoom, origin: _worldOf(point, zoom) - position);

  final Size size;
  final double zoom;

  /// The upper left corner in pixels of the world.
  final Offset origin;

  /// What lies in the middle of the whole map, covered or not.
  GeoPoint get center => pointAt(size.center(Offset.zero));

  MapView shifted(Offset by) =>
      MapView(size: size, zoom: zoom, origin: origin - by);

  Offset offsetOf(GeoPoint point) => _worldOf(point, zoom) - origin;

  GeoPoint pointAt(Offset position) {
    final at = (position + origin) / Mercator.worldSize(zoom);
    return GeoPoint(Mercator.lat(at.dy), Mercator.lng(at.dx));
  }

  double pixels(double metres, double lat) =>
      metres / Mercator.metresPerPixel(lat, zoom);

  static Offset _worldOf(GeoPoint point, double zoom) =>
      Offset(Mercator.x(point.lng), Mercator.y(point.lat)) *
      Mercator.worldSize(zoom);

  @override
  bool operator ==(Object other) =>
      other is MapView &&
      other.size == size &&
      other.zoom == zoom &&
      other.origin == origin;

  @override
  int get hashCode => Object.hash(size, zoom, origin);
}
