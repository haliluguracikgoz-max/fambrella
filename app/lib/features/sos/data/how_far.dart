import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// How far somebody who is coming still has to go, as far as their phone tells it.
///
/// Minutes only while they are really on the move. Otherwise the distance: somebody who
/// waits for help must never count minutes that nobody has measured.
@immutable
class HowFar {
  const HowFar._(this.metres, this.minutes);

  /// Null when nobody knows: no position, or an old one.
  static HowFar? of(LocPoint? from, GeoPoint? to, {required DateTime now}) {
    if (from == null || to == null) return null;
    if (now.difference(from.at) > const Duration(minutes: 5)) return null;
    final metres = GeoPoint(from.lat, from.lng).distanceTo(to);
    final speed = from.speed ?? 0;
    // Streets are longer than a line on the map. Somebody who stops at a crossing is
    // still on their way, so nobody is slower than their way of moving.
    final (detour, pace) = switch (from.motion) {
      'vehicle' => (1.4, math.max(speed, 7)),
      'walking' => (1.3, speed.clamp(1.2, 3.0)),
      _ => (1.0, 0.0),
    };
    final minutes = pace == 0 ? null : (metres * detour / pace / 60).ceil();
    return HowFar._(metres, minutes == null || minutes > 90 ? null : minutes);
  }

  final double metres;
  final int? minutes;

  bool get _isAlmostThere => metres < 100;

  /// As inside a sentence: "4 dakika uzakta".
  String away(FbFormat format) {
    final l10n = format.l10n;
    if (_isAlmostThere) return l10n.sosAlmostThere;
    return minutes == null
        ? l10n.sosDistanceAway(distance: format.distance(metres))
        : l10n.sosMinutesAway(n: minutes!);
  }

  /// For the end of a row: "4 dk".
  String short(FbFormat format) => minutes == null || _isAlmostThere
      ? format.distance(metres)
      : format.duration(Duration(minutes: minutes!));

  /// The one who will be there first.
  static HowFar? nearest(Iterable<HowFar?> all) {
    HowFar? nearest;
    for (final one in all.nonNulls) {
      if (nearest == null || one.metres < nearest.metres) nearest = one;
    }
    return nearest;
  }
}
