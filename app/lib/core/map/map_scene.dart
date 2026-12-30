import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:collection/collection.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/map_colors.dart';
import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:fambrella/core/map/marker_painter.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

/// A photo that is loaded already, by its address.
typedef PhotoOf = ui.Image? Function(String url);

/// What there is to draw for some items at one zoom: areas first, then ways, then markers
/// from back to front. The drawn map and MapLibre show the same scene.
///
/// The zoom decides who is too close to be told apart, so a map makes a new scene while
/// it zooms and passes the scene from [before]. Without it people would flicker between
/// one marker and two.
@immutable
class MapScene {
  factory MapScene(
    List<MapItem> items, {
    required FbColors colors,
    required double zoom,
    MapScene? before,
    PhotoOf? photoOf,
  }) {
    final people = items.whereType<MapPerson>().toList();
    final crowds = _together(
      _alone(people, zoom),
      before: before?._crowds ?? const [],
    ).sorted(_backToFront);
    return MapScene._(
      areas: [
        for (final item in items)
          if (item is MapPlace) ?_placeArea(item, colors),
        for (final person in people) ?_personArea(person, colors, zoom),
      ],
      ways: [
        for (final item in items)
          if (item is MapLine && item.points.length > 1)
            MapWay(
              id: item.id,
              points: item.points,
              color: mapTone(colors, item.tone),
              edge: colors.card,
              width: item.width,
              isDotted: item.dashed,
            ),
      ],
      markers: [
        for (final item in items)
          if (!_isInTheWay(item, crowds, zoom)) ?_sign(item, colors),
        for (final crowd in crowds)
          MapMarker(
            id: crowd.id,
            at: crowd.shown.length == 1
                ? _spotOf(crowd.shown.single.person)
                : _geoOf(crowd.spot, zoom),
            painter: crowd.painter(colors, photoOf),
            items: crowd.people,
          ),
      ],
      crowds: [for (final crowd in crowds) crowd.ids],
    );
  }

  const MapScene._({
    required this.areas,
    required this.ways,
    required this.markers,
    required List<Set<String>> crowds,
  }) : _crowds = crowds;

  final List<MapArea> areas;
  final List<MapWay> ways;
  final List<MapMarker> markers;

  /// Who stood together.
  final List<Set<String>> _crowds;

  /// Does what a finger at [position] means, and says whether there was anything.
  ///
  /// It means a face, also one in a group. But as long as a group can be told apart from
  /// closer by, it means the group, and the map goes there through [onCloser].
  bool tap(
    Offset position, {
    required MapView view,
    required EdgeInsets padding,
    required ValueChanged<MapCamera> onCloser,
  }) {
    for (final marker in markers.reversed) {
      final item = marker.itemAt(position - view.offsetOf(marker.at));
      if (item == null) continue;
      if (_closerTo(marker.items, view, padding) case final camera?) {
        onCloser(camera);
        return true;
      }
      if (item.onTap case final onTap?) {
        onTap();
        return true;
      }
    }
    return false;
  }

  static MapCamera? _closerTo(
    List<MapItem> items,
    MapView view,
    EdgeInsets padding,
  ) {
    final people = items.whereType<MapPerson>().toList();
    if (people.length < 2) return null;
    final camera = MapFit([
      for (final person in people) ...person.extent,
    ], maxZoom: 17);
    final zoom = MapView.of(camera, view.size, padding).zoom;
    final parted = _together(
      _alone(people, zoom),
      before: [
        {for (final person in people) person.id},
      ],
    );
    return zoom > view.zoom && parted.length > 1 ? camera : null;
  }

  /// The faces of those who are far away and not in sight. They wait at the edge of the
  /// part that is not covered, in the direction where they are.
  static List<EdgeMarker> atTheEdge(
    List<MapItem> items, {
    required MapView view,
    required EdgeInsets padding,
    required FbColors colors,
    PhotoOf? photoOf,
  }) {
    final free = padding.deflateRect(Offset.zero & view.size);
    const space = FacesPainter.plain + 8;
    if (free.width < 5 * space || free.height < 5 * space) return const [];
    final crowds = _together([
      for (final (i, person) in items.whereType<MapPerson>().indexed)
        if (person.isFarAway && !free.contains(view.offsetOf(person.at)))
          _Crowd([
            (
              order: i,
              person: person,
              spot: _towards(view.offsetOf(person.at), free.deflate(space)),
              isExact: false,
            ),
          ]),
    ], before: const []);
    return [
      for (final crowd in crowds)
        EdgeMarker(
          // Several faces need more room than one.
          at: _clampedTo(
            Rect.fromCenter(
              center: free.center,
              width: free.width - crowd.row.bounds.width - 16,
              height: free.height - 2 * space,
            ),
            crowd.spot,
          ),
          painter: crowd.painter(colors, photoOf),
          people: crowd.people,
        ),
    ];
  }
}

/// A circle with its real size: a place, or the area in which somebody is.
@immutable
class MapArea {
  const MapArea({
    required this.id,
    required this.at,
    required this.radiusM,
    required this.fill,
    required this.line,
    this.lineWidth = 1.5,
  });

  final String id;
  final GeoPoint at;
  final double radiusM;
  final Color fill;
  final Color line;
  final double lineWidth;

  @override
  bool operator ==(Object other) =>
      other is MapArea &&
      other.id == id &&
      other.at == at &&
      other.radiusM == radiusM &&
      other.fill == fill &&
      other.line == line &&
      other.lineWidth == lineWidth;

  @override
  int get hashCode => Object.hash(id, at, radiusM, fill, line, lineWidth);
}

/// A line with a light edge, so that it can be read on every ground, or a row of dots.
@immutable
class MapWay {
  const MapWay({
    required this.id,
    required this.points,
    required this.color,
    required this.edge,
    required this.width,
    required this.isDotted,
  });

  /// The size of a dot, and from one dot to the next. Dots have no edge.
  static const dot = 3.0;
  static const dotStep = 8.0;

  final String id;
  final List<GeoPoint> points;
  final Color color;
  final Color edge;
  final double width;
  final bool isDotted;

  /// With the edge on both sides.
  double get edgeWidth => width + 4;

  @override
  bool operator ==(Object other) =>
      other is MapWay &&
      other.id == id &&
      listEquals(other.points, points) &&
      other.color == color &&
      other.edge == edge &&
      other.width == width &&
      other.isDotted == isDotted;

  @override
  int get hashCode =>
      Object.hash(id, Object.hashAll(points), color, edge, width, isDotted);
}

/// What stands on one point: a face, several faces side by side, or a sign.
///
/// Two are equal when they look the same. The [items] of the newer one may still do
/// something else, so a finger always asks the newest scene.
@immutable
class MapMarker {
  const MapMarker({
    required this.id,
    required this.at,
    required this.painter,
    required this.items,
  });

  /// Stays the same as long as the first of the people here stays, so that a marker
  /// glides on when somebody joins or leaves.
  final String id;
  final GeoPoint at;
  final MarkerPainter painter;

  /// In the order of the drawing. Whoever is behind the "+2" follows at the end.
  final List<MapItem> items;

  /// Whom a finger means that is [from] the position. The "+2" means the first person
  /// behind it: once lit, that one stands in front and the next can be reached.
  MapItem? itemAt(Offset from) {
    final part = painter.partAt(from);
    return part == null ? null : items[part];
  }

  @override
  bool operator ==(Object other) =>
      other is MapMarker &&
      other.id == id &&
      other.at == at &&
      other.painter == painter;

  @override
  int get hashCode => Object.hash(id, at, painter);
}

/// Faces at the edge of the map, [at] a place on the screen.
@immutable
class EdgeMarker {
  const EdgeMarker({
    required this.at,
    required this.painter,
    required this.people,
  });

  final Offset at;
  final MarkerPainter painter;
  final List<MapPerson> people;
}

// Pixels of the world

Offset _pixelOf(GeoPoint at, double zoom) =>
    Offset(Mercator.x(at.lng), Mercator.y(at.lat)) * Mercator.worldSize(zoom);

GeoPoint _geoOf(Offset pixel, double zoom) {
  final at = pixel / Mercator.worldSize(zoom);
  return GeoPoint(Mercator.lat(at.dy), Mercator.lng(at.dx));
}

/// Where the straight line from the middle of [area] to [goal] leaves it.
Offset _towards(Offset goal, Rect area) {
  final way = goal - area.center;
  return area.center +
      way *
          math.min(
            area.width / 2 / math.max(1e-9, way.dx.abs()),
            area.height / 2 / math.max(1e-9, way.dy.abs()),
          );
}

Offset _clampedTo(Rect area, Offset at) => Offset(
  at.dx.clamp(area.left, area.right),
  at.dy.clamp(area.top, area.bottom),
);

// Places and other signs

MapArea? _placeArea(MapPlace place, FbColors colors) {
  final radius = place.radiusM;
  if (radius == null) return null;
  return MapArea(
    id: place.id,
    at: place.at,
    radiusM: radius,
    // A little brighter inside, as if somebody had switched on a light there.
    fill: colors.isDark
        ? colors.ink.withValues(alpha: 0.09)
        : FacesPainter.white.withValues(alpha: 0.6),
    line: colors.ink,
  );
}

/// A place on the map of the family makes room for people, and for the map itself when
/// it is seen from far away.
bool _isInTheWay(MapItem item, List<_Crowd> crowds, double zoom) {
  if (item is! MapPlace || !item.isQuiet) return false;
  if (zoom < 14) return true;
  final at = _pixelOf(item.at, zoom);
  final sign = FaceRow(const [14], leads: false, hasTail: false);
  return crowds.any(
    (crowd) =>
        (crowd.spot - at).distance < 28 ||
        crowd.row.gapTo(sign, crowd.spot, at) < 0,
  );
}

MapMarker? _sign(MapItem item, FbColors colors) {
  MapMarker marker(GeoPoint at, MarkerPainter painter) =>
      MapMarker(id: item.id, at: at, painter: painter, items: [item]);
  switch (item) {
    case MapPlace(:final at, icon: final icon?, isLit: true):
      return marker(
        at,
        FacesPainter([
          (
            letter: '',
            photo: null,
            icon: icon,
            color: colors.card,
            ink: colors.ink,
            ring: colors.sun,
            radius: FacesPainter.lit,
            isPale: false,
          ),
        ], shadow: colors.shadow),
      );
    case MapPlace(:final at, icon: final icon?):
      return marker(
        at,
        SignPainter(
          icon: icon,
          fill: colors.card,
          color: colors.ink,
          shadow: colors.shadow,
        ),
      );
    case MapPin(:final at, :final icon, :final tone):
      return marker(
        at,
        SignPainter(
          icon: icon,
          fill: colors.card,
          color: colors.ink,
          shadow: colors.shadow,
          border: mapTone(colors, tone),
          diameter: 36,
        ),
      );
    case MapDot(:final at, :final tone):
      return marker(
        at,
        DotPainter(fill: colors.card, color: mapTone(colors, tone)),
      );
    case MapPlace() || MapPerson() || MapLine():
      return null;
  }
}

// People

/// Where the marker of a person stands: on the position, or on the rim of the circle.
GeoPoint _spotOf(MapPerson person) => switch (person.approximateRadiusM) {
  final radius? => person.at.offset(radius, 0),
  null => person.at,
};

/// Only who is lit or in danger has a ring in a colour.
Color? _ringOf(MapPerson person, FbColors colors) =>
    person.state == FbPersonState.sos
    ? colors.sos
    : person.isLit
    ? colors.sun
    : null;

/// The circle somebody is in, or the one that says how exact the position is.
MapArea? _personArea(MapPerson person, FbColors colors, double zoom) {
  final color = _ringOf(person, colors) ?? colors.tint(person.colorIndex);
  if (person.approximateRadiusM case final radius?) {
    return MapArea(
      id: person.id,
      at: person.at,
      radiusM: radius,
      fill: color.withValues(alpha: 0.2),
      line: color,
      lineWidth: person.isLit ? 3 : 2,
    );
  }
  final accuracy = person.accuracyM;
  if (accuracy == null || !person.standsOut) return null;
  // Below that it would only be a smudge around the tip.
  if (accuracy < 24 * Mercator.metresPerPixel(person.at.lat, zoom)) return null;
  return MapArea(
    id: person.id,
    at: person.at,
    radiusM: accuracy,
    fill: color.withValues(alpha: 0.14),
    line: color.withValues(alpha: 0.5),
  );
}

/// Whoever is lit stands in front of everybody, then who is in danger. Of the others the
/// one further south, as if they stood there.
int _backToFront(_Crowd a, _Crowd b) {
  final byRank = b.rank.compareTo(a.rank);
  return byRank != 0 ? byRank : a.spot.dy.compareTo(b.spot.dy);
}

/// Two limits for the space between two faces: closer than the first and they become one
/// marker, further than the second and they part again. For two faces side by side that
/// is 48 and 60 from tip to tip.
const _joinsBelow = 4.0;
const _partsAbove = 16.0;

/// Who shares a marker. Starts with everybody alone and puts the closest together until
/// all have room.
List<_Crowd> _together(
  List<_Crowd> alone, {
  required List<Set<String>> before,
}) {
  final crowds = [...alone];
  for (;;) {
    var most = 0.0;
    (int, int)? closest;
    for (final (i, a) in crowds.indexed) {
      for (final (j, b) in crowds.indexed.skip(i + 1)) {
        final wereTogether = before.any(
          (ids) =>
              ids.intersection(a.ids).isNotEmpty &&
              ids.intersection(b.ids).isNotEmpty,
        );
        final tooClose =
            (wereTogether ? _partsAbove : _joinsBelow) -
            a.row.gapTo(b.row, a.spot, b.spot);
        if (tooClose <= most) continue;
        most = tooClose;
        closest = (i, j);
      }
    }
    if (closest == null) return crowds;
    final joining = crowds.removeAt(closest.$2);
    crowds[closest.$1] = _Crowd([...crowds[closest.$1]._all, ...joining._all]);
  }
}

List<_Crowd> _alone(List<MapPerson> people, double zoom) => [
  for (final (i, person) in people.indexed)
    _Crowd([
      (
        order: i,
        person: person,
        spot: _pixelOf(_spotOf(person), zoom),
        isExact: person.approximateRadiusM == null,
      ),
    ]),
];

/// Somebody in a [_Crowd]: their place in the family, where a marker of their own would
/// stand, and whether they really are there.
typedef _One = ({int order, MapPerson person, Offset spot, bool isExact});

/// One person, or several who share a marker.
class _Crowd {
  _Crowd(Iterable<_One> all)
    : _all = all.sorted((a, b) {
        final byRank = _rankOf(a.person).compareTo(_rankOf(b.person));
        return byRank != 0 ? byRank : a.order.compareTo(b.order);
      });

  /// So many faces side by side, the "+2" included.
  static const _most = 3;

  /// Whoever stands out first, then as in the family.
  final List<_One> _all;

  late final people = [for (final one in _all) one.person];
  late final ids = {for (final one in _all) one.person.id};
  late final String id = minBy(_all, (one) => one.order)!.person.id;
  int get rank => _rankOf(people.first);
  bool get _leads => people.length > 1 && people.first.standsOut;

  /// Nobody who stands out is ever behind the "+2".
  late final int _faces = people.length <= _most
      ? people.length
      : math.max(_most - 1, people.where((one) => one.standsOut).length);
  int get _more => people.length - _faces;

  /// Whose position the marker shows: of whoever leads, otherwise the middle of all
  /// whose position is known.
  late final List<_One> shown = _leads
      ? [_all.first]
      : switch (_all.where((one) => one.isExact).toList()) {
          [] => _all,
          final exact => exact,
        };

  late final Offset spot =
      [for (final one in shown) one.spot].reduce((a, b) => a + b) /
      shown.length.toDouble();

  late final row = FaceRow(
    [
      for (final one in people.take(_faces)) _radiusOf(one),
      if (_more > 0) FacesPainter.plain,
    ],
    leads: _leads,
    hasTail: _hasTail,
  );

  bool get _hasTail => shown.first.isExact;

  FacesPainter painter(FbColors colors, PhotoOf? photoOf) => FacesPainter(
    [
      for (final one in people.take(_faces))
        (
          letter: FbAvatar.initial(one.name),
          photo: switch (one.photoUrl) {
            final url? => photoOf?.call(url),
            null => null,
          },
          icon: null,
          color: colors.tint(one.colorIndex),
          ink: FbColors.inkOnTint,
          ring: _ringOf(one, colors) ?? FacesPainter.white,
          radius: _radiusOf(one),
          isPale: one.state.dimmed,
        ),
      if (_more > 0) FacesPainter.more(_more),
    ],
    shadow: colors.shadow,
    leads: _leads,
    hasTail: _hasTail,
  );

  static double _radiusOf(MapPerson person) =>
      person.isLit ? FacesPainter.lit : FacesPainter.plain;

  static int _rankOf(MapPerson person) => person.isLit
      ? 0
      : person.state == FbPersonState.sos
      ? 1
      : person.isFollowed
      ? 2
      : 3;
}
