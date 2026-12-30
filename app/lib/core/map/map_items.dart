import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/widgets.dart';

/// Something on the map. Items with the same [id] move instead of jumping.
@immutable
sealed class MapItem {
  const MapItem({required this.id, this.onTap, this.spoken});

  /// Unique on the map: `person-<id>`, `place-<id>`.
  final String id;
  final VoidCallback? onTap;

  /// For screen readers.
  final String? spoken;
}

/// A person: the avatar with a white ring and a tail, or a soft circle with the name
/// inside when only the area is shared.
final class MapPerson extends MapItem {
  const MapPerson({
    required super.id,
    required this.at,
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.state = FbPersonState.ok,
    this.isLit = false,
    this.approximateRadiusM,
    this.accuracyM,
    super.onTap,
    super.spoken,
  });

  final GeoPoint at;
  final String name;
  final int colorIndex;
  final String? photoUrl;
  final FbPersonState state;

  /// The one person who is selected: a yellow ring, above the others.
  final bool isLit;

  /// Set when only the area may be shown. There is no pin then.
  final double? approximateRadiusM;

  /// Drawn as a faint circle when the position is not exact.
  final double? accuracyM;
}

/// A named place with the circle in which somebody counts as "there".
final class MapPlace extends MapItem {
  const MapPlace({
    required super.id,
    required this.at,
    required this.radiusM,
    required this.name,
    required this.icon,
    this.isLit = false,
    super.onTap,
    super.spoken,
  });

  final GeoPoint at;
  final double radiusM;
  final String name;
  final IconData icon;

  /// The place that is being looked at or edited.
  final bool isLit;
}

/// A single spot: the goal of a trip, where an SOS started.
final class MapPin extends MapItem {
  const MapPin({
    required super.id,
    required this.at,
    required this.icon,
    this.tone = MapTone.ink,
    super.onTap,
    super.spoken,
  });

  final GeoPoint at;
  final IconData icon;
  final MapTone tone;
}

/// A way that was gone, or the way that remains.
final class MapLine extends MapItem {
  const MapLine({
    required super.id,
    required this.points,
    this.tone = MapTone.ink,
    this.dashed = false,
  });

  final List<GeoPoint> points;
  final MapTone tone;

  /// For a way that is only expected.
  final bool dashed;
}

enum MapTone { ink, soft, rain, sos }

/// Where the map looks.
@immutable
sealed class MapCamera {
  const MapCamera();
}

/// Looks at one point, in the middle of the part that is not covered.
final class MapAt extends MapCamera {
  const MapAt(this.point, {this.zoom = 15});

  final GeoPoint point;
  final double zoom;
}

/// Shows all [points] at once.
final class MapFit extends MapCamera {
  const MapFit(this.points, {this.maxZoom = 15});

  final List<GeoPoint> points;
  final double maxZoom;
}
