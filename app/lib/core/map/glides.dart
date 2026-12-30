import 'package:collection/collection.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:flutter/animation.dart';

/// Lets faces and circles go to their new places instead of jumping there.
class Glides {
  /// For somebody who has moved.
  static const moving = Duration(milliseconds: 800);

  /// For faces that part or join while the map zooms.
  static const parting = Duration(milliseconds: 240);

  /// Quick at first, then softer and softer. The camera of MapLibre eases the same way,
  /// so somebody the map follows stays in the middle.
  static const curve = Cubic(0, 0, 0.25, 1);

  final _running = <String, _Glide>{};
  Duration _now = Duration.zero;

  bool get isMoving => _running.isNotEmpty;

  /// One picture further.
  void pass(Duration time) {
    _now += time;
    _running.removeWhere((_, glide) => glide.end <= _now);
  }

  /// From now on everything is where it belongs.
  void stop() => _running.clear();

  GeoPoint placeOf(MapMarker marker) => _placeOf(_marker(marker.id), marker.at);

  GeoPoint middleOf(MapArea area) => _placeOf(_area(area.id), area.at);

  /// Everything in [next] comes from where it is in [before], a face that leaves a group
  /// from the group. What is new appears in its place, and so does whoever comes from so
  /// far that nobody would see the way.
  void follow(MapScene before, MapScene next, {required MapView view}) {
    final glides = <String, _Glide>{};
    void go(String key, GeoPoint from, GeoPoint to, Duration time) {
      final way = view.offsetOf(to) - view.offsetOf(from);
      if (way.distance < 0.5 || way.distance > view.size.longestSide) return;
      final running = _running[key];
      final isOnTheWay =
          running != null &&
          (view.offsetOf(running.to) - view.offsetOf(to)).distance < 0.5;
      glides[key] = isOnTheWay
          ? running
          : _Glide(from: from, to: to, start: _now, time: time);
    }

    for (final marker in next.markers) {
      final ids = {for (final item in marker.items) item.id};
      final origin =
          before.markers.firstWhereOrNull((m) => m.id == marker.id) ??
          before.markers.firstWhereOrNull(
            (m) => m.items.any((item) => ids.contains(item.id)),
          );
      if (origin == null) continue;
      final isSame =
          origin.items.length == ids.length &&
          origin.items.every((item) => ids.contains(item.id));
      go(
        _marker(marker.id),
        placeOf(origin),
        marker.at,
        isSame ? moving : parting,
      );
    }
    for (final area in next.areas) {
      final origin = before.areas.firstWhereOrNull((a) => a.id == area.id);
      if (origin == null) continue;
      go(_area(area.id), middleOf(origin), area.at, moving);
    }
    _running
      ..clear()
      ..addAll(glides);
  }

  GeoPoint _placeOf(String key, GeoPoint goal) =>
      _running[key]?.at(_now) ?? goal;

  static String _marker(String id) => 'marker $id';
  static String _area(String id) => 'area $id';
}

class _Glide {
  const _Glide({
    required this.from,
    required this.to,
    required this.start,
    required this.time,
  });

  final GeoPoint from;
  final GeoPoint to;
  final Duration start;
  final Duration time;

  Duration get end => start + time;

  GeoPoint at(Duration now) {
    final part = Glides.curve.transform(
      ((now - start).inMicroseconds / time.inMicroseconds).clamp(0, 1),
    );
    return GeoPoint(
      from.lat + (to.lat - from.lat) * part,
      from.lng + (to.lng - from.lng) * part,
    );
  }
}
