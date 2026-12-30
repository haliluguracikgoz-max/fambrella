import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

/// A part of a day: somewhere, on the way, or nothing known.
@immutable
sealed class DayPart {
  const DayPart(this.from, this.to);

  final DateTime from;
  final DateTime to;

  Duration get duration => to.difference(from);

  /// Finds it again after the day has grown, when its ends may have moved a little.
  DateTime get middle => from.add(duration ~/ 2);
}

/// Somewhere for a while.
final class Stay extends DayPart {
  const Stay(super.from, super.to, {required this.at, this.place});

  factory Stay.fromJson(Json json) {
    final from = json.time('from');
    return Stay(
      from,
      json.time('to'),
      at: GeoPoint(json.number('lat'), json.number('lng')),
      place: json.objectOrNull(
        'place',
        (place) => PlaceVisit(
          id: place.str('id'),
          name: place.str('name'),
          kind: place.choice('kind', PlaceKind.values, or: PlaceKind.other),
          since: from,
        ),
      ),
    );
  }

  final GeoPoint at;

  /// If it was at a place of the family.
  final PlaceVisit? place;

  /// The same place as [other], also when it has no name.
  bool isWhere(Stay other) => place == null && other.place == null
      ? at.distanceTo(other.at) < 150
      : place?.id == other.place?.id;
}

/// A phone can tell walking from riding, but not a bus from a ferry.
enum MoveKind { walking, vehicle, unknown }

/// On the way.
final class Move extends DayPart {
  const Move(
    super.from,
    super.to, {
    required this.distanceM,
    required this.kind,
  });

  factory Move.fromJson(Json json) => Move(
    json.time('from'),
    json.time('to'),
    distanceM: json.integer('distanceM'),
    kind: json.choice('motion', MoveKind.values, or: MoveKind.unknown),
  );

  final int distanceM;
  final MoveKind kind;
}

/// Nothing is known. Nobody can say why: the phone may have been off, or the position
/// was not shared.
final class Gap extends DayPart {
  const Gap(super.from, super.to);
}

/// A day of somebody, as far as I was allowed to see it at the time.
@immutable
class HistoryDay {
  const HistoryDay({
    required this.day,
    required this.availableFrom,
    this.known = const [],
    this.trail = const [],
  });

  factory HistoryDay.fromJson(Json json) => HistoryDay(
    day: json.day('day'),
    availableFrom: json.day('availableFrom'),
    known: [
      ...json.list('stays', Stay.fromJson),
      ...json.list('moves', Move.fromJson),
    ]..sort((a, b) => a.from.compareTo(b.from)),
    trail: [
      for (final point in json['points'] as List<dynamic>)
        if (point case [final int at, final num lat, final num lng, ...])
          (
            at: DateTime.fromMillisecondsSinceEpoch(at * 1000, isUtc: true),
            point: GeoPoint(lat.toDouble(), lng.toDouble()),
          ),
    ],
  );

  final DateTime day;

  /// The first day there is.
  final DateTime availableFrom;

  /// Stays and moves, in order.
  final List<DayPart> known;
  final List<({DateTime at, GeoPoint point})> trail;

  /// A silence is worth a line after the same time after which a phone counts as
  /// unreachable. The server tells a gap between two parts by the same measure.
  static const _silence = Duration(minutes: 45);

  /// The whole day in order, with what is not known.
  List<DayPart> get parts {
    if (known.isEmpty) return const [];
    return [
      // The first day begins when somebody joined. There is nothing missing before.
      if (day.isAfter(availableFrom) &&
          known.first.from.difference(day) > _silence)
        Gap(day.toUtc(), known.first.from),
      for (final (i, part) in known.indexed) ...[
        if (i > 0 && part.from.isAfter(known[i - 1].to))
          Gap(known[i - 1].to, part.from),
        part,
      ],
      if (_end.difference(known.last.to) > _silence)
        Gap(known.last.to, _end.toUtc()),
    ];
  }

  /// The end of the day, or now.
  DateTime get _end {
    final end = DateTime(day.year, day.month, day.day + 1);
    final now = clock.now();
    return now.isBefore(end) ? now : end;
  }

  /// Whether somebody was already there when the day began.
  bool beganBefore(DayPart part) =>
      part is Stay &&
      part == known.first &&
      part.from.difference(day) <= _silence;

  /// Whether somebody was still there when the day ended, or is there now.
  bool goesOn(DayPart part) => part is Stay && part == latest;

  /// What went on until the end of the day, or goes on now. Null when nothing has been
  /// heard for too long.
  DayPart? get latest =>
      known.isNotEmpty && _end.difference(known.last.to) <= _silence
      ? known.last
      : null;

  /// When whoever is still on the way set off: first on foot, then by bus.
  DateTime? get onTheWaySince {
    if (latest is! Move) return null;
    var first = known.length - 1;
    while (first > 0 &&
        known[first - 1] is Move &&
        !known[first].from.isAfter(known[first - 1].to)) {
      first--;
    }
    return known[first].from;
  }

  /// Where somebody was from the first to the last minute, with nothing unknown.
  Stay? get wholeDay => switch (known) {
    [final Stay stay] when beganBefore(stay) && goesOn(stay) => stay,
    _ => null,
  };

  /// Every place once.
  List<Stay> get places {
    final places = <Stay>[];
    for (final stay in known.whereType<Stay>()) {
      if (!places.any(stay.isWhere)) places.add(stay);
    }
    return places;
  }

  /// What one asks about first: the longest stay that was not at home.
  Stay? get mainStay {
    final stays = known.whereType<Stay>();
    final out = stays.where((stay) => stay.place?.kind != PlaceKind.home);
    return (out.isEmpty ? stays : out).fold(
      null,
      (longest, stay) =>
          longest == null || stay.duration > longest.duration ? stay : longest,
    );
  }

  /// The stay that [moment] belongs to.
  Stay? stayAt(DateTime moment) => known.whereType<Stay>().firstWhereOrNull(
    (stay) => !moment.isBefore(stay.from) && moment.isBefore(stay.to),
  );

  /// Everywhere at once, for the map.
  List<GeoPoint> get everywhere => [
    for (final way in ways) ...way.points,
    for (final stay in places) stay.at,
  ];

  /// The way during [part].
  List<GeoPoint> along(DayPart part) => _between(part.from, part.to);

  /// The way of the day in pieces, because nobody knows how somebody came from one to
  /// the next.
  List<DayWay> get ways {
    final ways = <DayWay>[];
    var first = 0;
    for (var i = 1; i <= known.length; i++) {
      if (i < known.length && !known[i].from.isAfter(known[i - 1].to)) continue;
      final (from, to) = (known[first], known[i - 1]);
      ways.add(
        DayWay(
          points: _between(from.from, to.to),
          startsInDark: from is Move && first > 0,
          endsInDark: to is Move && i < known.length,
        ),
      );
      first = i;
    }
    return ways;
  }

  List<GeoPoint> _between(DateTime from, DateTime to) => [
    for (final (:at, :point) in trail)
      if (!at.isBefore(from) && !at.isAfter(to)) point,
  ];
}

/// A piece of the way of a day.
@immutable
class DayWay {
  const DayWay({
    required this.points,
    this.startsInDark = false,
    this.endsInDark = false,
  });

  final List<GeoPoint> points;

  /// Somebody was on the way before that, or went on afterwards, and nothing is known.
  final bool startsInDark;
  final bool endsInDark;
}
