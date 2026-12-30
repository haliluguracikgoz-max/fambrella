import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/widgets.dart';

/// Something on the map. Items with the same [id] move instead of jumping.
///
/// What they look like is worked out in `MapScene`, the same for the drawn map and for
/// MapLibre.
@immutable
sealed class MapItem {
  const MapItem({required this.id, this.onTap});

  /// Unique on the map: `person-<id>`, `place-<id>`.
  final String id;
  final VoidCallback? onTap;
}

/// A person: the face in a white ring with a small tail, whose tip is the position.
///
/// People at one address, or too close to be told apart, become one marker with their
/// faces side by side. A tap on a face is still a tap on that person.
final class MapPerson extends MapItem {
  const MapPerson({
    required super.id,
    required this.at,
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.state = FbPersonState.ok,
    this.isLit = false,
    this.isFollowed = false,
    this.isFarAway = false,
    this.approximateRadiusM,
    this.accuracyM,
    super.onTap,
  });

  final GeoPoint at;
  final String name;
  final int colorIndex;
  final String? photoUrl;
  final FbPersonState state;

  /// The one person who is selected: larger, with a yellow ring.
  final bool isLit;

  /// The family follows this person on a trip.
  final bool isFollowed;

  /// In another city or country, too far to be shown together with the others. While
  /// their place is not in sight, the face waits at the edge of the map, in the
  /// direction where they are.
  final bool isFarAway;

  /// Set when only the area may be shown: a circle with the face on its rim, where
  /// nobody takes it for the place. There is no tail then.
  final double? approximateRadiusM;

  /// Drawn as a faint circle around whoever stands out, when the position is not exact.
  final double? accuracyM;

  /// Never behind a "+2": in a group this person stands in front, at their own spot.
  bool get standsOut => isLit || isFollowed || state == FbPersonState.sos;

  /// What has to be in sight so that one sees where this person is.
  List<GeoPoint> get extent => switch (approximateRadiusM) {
    final radius? => [
      for (final bearing in const [0.0, 90.0, 180.0, 270.0])
        at.offset(radius, bearing),
    ],
    null => [at],
  };
}

/// A named place: a ring with the real size of the place, and its sign.
final class MapPlace extends MapItem {
  const MapPlace({
    required super.id,
    required this.at,
    required this.name,
    this.radiusM,
    this.icon,
    this.isLit = false,
    super.onTap,
  }) : isQuiet = false;

  /// On the map of the family: only the sign, from zoom 14 on, and only where nobody
  /// stands.
  const MapPlace.quiet({
    required super.id,
    required this.at,
    required this.name,
    required IconData this.icon,
    super.onTap,
  }) : radiusM = null,
       isLit = false,
       isQuiet = true;

  final GeoPoint at;
  final String name;

  /// In here somebody counts as "there". Without it there is only the sign, for example
  /// home on the line of a day.
  final double? radiusM;

  /// Without it there is only the ring, for example when people stand inside it.
  final IconData? icon;

  /// The place that is being looked at or edited: the sign becomes a pin like the one of
  /// a person who is lit.
  final bool isLit;
  final bool isQuiet;
}

/// The goal of a trip, or another single spot: a sign with a border.
final class MapPin extends MapItem {
  const MapPin({
    required super.id,
    required this.at,
    required this.icon,
    this.tone = MapTone.ink,
    super.onTap,
  });

  final GeoPoint at;
  final IconData icon;
  final MapTone tone;
}

/// A small ring where a line begins or ends although the person went on: from here on
/// nothing is known.
final class MapDot extends MapItem {
  const MapDot({required super.id, required this.at, this.tone = MapTone.ink});

  final GeoPoint at;
  final MapTone tone;
}

/// A way that was gone, or the way that remains.
final class MapLine extends MapItem {
  const MapLine({
    required super.id,
    required this.points,
    this.tone = MapTone.ink,
    this.width = 4,
    this.dashed = false,
  });

  final List<GeoPoint> points;
  final MapTone tone;

  /// Without the light edge of 2 on both sides.
  final double width;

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
  const MapAt(this.point, {this.zoom = 15}) : below = 0;

  /// Looks at a person who is lit: the marker stands above its point, and it is the
  /// marker that has to be in the middle.
  const MapAt.person(this.point, {this.zoom = 15}) : below = 33;

  /// Without any position it is better to be far out than in a wrong city.
  const MapAt.farOut() : point = const GeoPoint(41, 29), zoom = 4, below = 0;

  final GeoPoint point;
  final double zoom;

  /// How far below the middle the point lies.
  final double below;
}

/// Shows all [points] at once.
final class MapFit extends MapCamera {
  const MapFit(this.points, {this.maxZoom = 15});

  /// So much stays free around the points: a marker stands above its point.
  static const room = EdgeInsets.fromLTRB(40, 64, 40, 24);

  final List<GeoPoint> points;
  final double maxZoom;
}
