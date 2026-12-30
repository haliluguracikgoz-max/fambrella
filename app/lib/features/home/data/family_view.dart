import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// Whom the map of the family leaves out because they are in another country or at the
/// other end of this one. Everybody is within reach of the next one of their group; the
/// map shows the group with the most other people in it, so that whoever travels sees the
/// family and not only themselves.
Set<String> farAwayFromFamily(Map<String, GeoPoint> people, {String? me}) {
  final groups = <Set<String>>[];
  for (final MapEntry(key: id, value: at) in people.entries) {
    final near = [
      for (final group in groups)
        if (group.any((other) => people[other]!.distanceTo(at) < _reach)) group,
    ];
    groups
      ..removeWhere(near.contains)
      ..add({for (final group in near) ...group, id});
  }
  if (groups.length < 2) return const {};

  int others(Set<String> group) => group.where((id) => id != me).length;
  // The order of the family decides between two that are the same.
  final first = people.keys.toList();
  final shown = groups.reduce((a, b) {
    final byOthers = others(a).compareTo(others(b));
    if (byOthers != 0) return byOthers > 0 ? a : b;
    if (a.contains(me) != b.contains(me)) return a.contains(me) ? a : b;
    return a.map(first.indexOf).min < b.map(first.indexOf).min ? a : b;
  });
  return people.keys.toSet().difference(shown);
}

/// Metres.
const _reach = 300000.0;

/// Whether the map has to look anew to go on showing the family. It moved to [shown] and
/// people are at [now]. For a few steps it stays where it is, otherwise it would never
/// rest: somebody has to leave the part it shows, or the family has come much closer
/// together.
bool needsNewLook(List<GeoPoint> shown, List<GeoPoint> now) {
  if (now.isEmpty) return false;
  if (shown.isEmpty) return true;
  final before = GeoBounds.of(shown);
  final after = GeoBounds.of(now);
  final (width, height) = _sizeOf(before);
  final (newWidth, newHeight) = _sizeOf(after);

  // As the crow flies: a tenth more on every side, and at least a few streets.
  final corner = GeoPoint(before.south, before.west);
  final beyond = GeoPoint(before.north, before.east);
  final side = math.max(width * 0.1, _streets);
  final top = math.max(height * 0.1, _streets);
  final southWest = corner.offset(top, 180).offset(side, 270);
  final northEast = beyond.offset(top, 0).offset(side, 90);
  final isInside =
      after.south >= southWest.lat &&
      after.west >= southWest.lng &&
      after.north <= northEast.lat &&
      after.east <= northEast.lng;
  if (!isInside) return true;

  final most = math.max(width, height);
  // The map does not go closer than this anyway.
  return most > 1500 && math.max(newWidth, newHeight) < most * 0.4;
}

const _streets = 300.0;

(double, double) _sizeOf(GeoBounds bounds) {
  final GeoBounds(:south, :west, :north, :east) = bounds;
  return (
    GeoPoint(south, west).distanceTo(GeoPoint(south, east)),
    GeoPoint(south, west).distanceTo(GeoPoint(north, west)),
  );
}
