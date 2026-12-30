import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:flutter/material.dart' show TimeOfDay;

/// When most people take their medicine.
abstract final class UsualTimes {
  static const morning = TimeOfDay(hour: 9, minute: 0);
  static const noon = TimeOfDay(hour: 13, minute: 0);
  static const evening = TimeOfDay(hour: 21, minute: 0);
  static const all = [morning, noon, evening];
}

/// The times one can choose with a tap, in the order of the day: the [own] ones of a
/// medicine, and beside them good suggestions, four in all.
///
/// Whoever takes something at 09:30 anyway takes the new one then too, and does not need
/// "Sabah 09:00" beside it. [taken] holds a time once for every medicine.
List<TimeOfDay> offeredTimes(
  List<TimeOfDay> taken, {
  List<TimeOfDay> own = const [],
}) {
  final often = groupBy(taken, (time) => time);
  final known = often.keys.sorted((a, b) {
    final more = often[b]!.length.compareTo(often[a]!.length);
    return more != 0 ? more : a.compareTo(b);
  });
  final replaced = {for (final time in known) _nearest(time)};
  final suggested = {
    // One of each part of the day first, then what else there is.
    for (final usual in replaced)
      known.firstWhere((time) => _nearest(time) == usual),
    ...UsualTimes.all.where((usual) => !replaced.contains(usual)),
    ...known,
  }.whereNot(own.contains);
  return {
    ...own,
    ...suggested.take(math.max(0, 4 - own.length)),
  }.sorted((a, b) => a.compareTo(b));
}

TimeOfDay _nearest(TimeOfDay time) =>
    minBy(UsualTimes.all, (usual) => (_minutes(usual) - _minutes(time)).abs())!;

int _minutes(TimeOfDay time) => time.hour * 60 + time.minute;
