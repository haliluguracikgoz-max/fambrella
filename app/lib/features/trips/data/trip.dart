import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

enum TripStatus { active, late, arrived, ended }

/// Who closed a trip that did not end by arriving.
enum TripEnd {
  traveller,

  /// Nobody of those who could see it is in the family any more.
  nobody,

  /// Nothing was seen of an arrival for hours.
  time,
}

/// Where a trip leads. A copy: it stays as it was when the place changes.
@immutable
class TripGoal {
  const TripGoal({
    required this.name,
    required this.kind,
    required this.at,
    required this.radiusM,
    this.placeId,
  });

  factory TripGoal.fromJson(Json json) => TripGoal(
    placeId: json.strOrNull('placeId'),
    name: json.str('name'),
    kind: json.choice('kind', PlaceKind.values, or: PlaceKind.other),
    at: GeoPoint(json.number('lat'), json.number('lng')),
    radiusM: json.number('radiusM'),
  );

  /// Null for a point that was only chosen on the map.
  final String? placeId;
  final String name;
  final PlaceKind kind;
  final GeoPoint at;
  final double radiusM;
}

/// Somebody is on the way, and some of the family see them until they arrive. As in
/// `docs/api/features.md`, "Trips".
@immutable
class Trip {
  const Trip({
    required this.id,
    required this.memberId,
    required this.goal,
    required this.followerIds,
    required this.status,
    required this.startedAt,
    this.dueAt,
    this.awaitedAt,
    this.etaAt,
    this.remainingM,
    this.silentSince,
    this.checkinId,
    this.endedAt,
    this.endedBy,
  });

  factory Trip.fromJson(Json json) => Trip(
    id: json.str('id'),
    memberId: json.str('memberId'),
    goal: json.object('dest', TripGoal.fromJson),
    followerIds: json.strings('followerIds'),
    status: json.choice('status', TripStatus.values, or: TripStatus.ended),
    startedAt: json.time('startedAt'),
    dueAt: json.timeOrNull('dueAt'),
    awaitedAt: json.timeOrNull('awaitedAt'),
    etaAt: json.timeOrNull('etaAt'),
    remainingM: json.numberOrNull('remainingM'),
    silentSince: json.timeOrNull('silentSince'),
    checkinId: json.strOrNull('checkinId'),
    endedAt: json.timeOrNull('endedAt'),
    endedBy: json['endedBy'] == null
        ? null
        : json.choice('endedBy', TripEnd.values, or: TripEnd.time),
  );

  final String id;
  final String memberId;
  final TripGoal goal;
  final List<String> followerIds;
  final TripStatus status;
  final DateTime startedAt;

  /// Set by the traveller. It counts instead of what we reckon.
  final DateTime? dueAt;

  /// Being late is counted from here.
  final DateTime? awaitedAt;

  /// When they will be there. Null as long as nobody can say.
  final DateTime? etaAt;
  final double? remainingM;

  /// Since when the phone has been silent, once that is worth a word.
  final DateTime? silentSince;

  /// The question whether they are well, asked when they are late.
  final String? checkinId;
  final DateTime? endedAt;
  final TripEnd? endedBy;

  bool get isRunning =>
      status == TripStatus.active || status == TripStatus.late;
}

/// Every trip that is going on and that I may see, my own too. The newest first.
final runningTripsProvider = cachedRead<List<Trip>>(
  request: (ref) => ReadRequest(
    '${ref.watch(familyPathProvider)}/trips',
    query: const {'status': 'active'},
  ),
  decode: (json) => readList(json, Trip.fromJson),
  refreshOn: const {'trip.changed', 'checkin.changed'},
);

/// One trip, also when it is over.
final tripProvider = cachedReadBy<Trip, String>(
  request: (ref, id) =>
      ReadRequest('${ref.watch(familyPathProvider)}/trips/$id'),
  decode: (json) => Trip.fromJson(json! as Json),
  refreshOn: const {'trip.changed', 'checkin.changed'},
);

/// One spot of a way.
typedef WayPoint = ({DateTime at, GeoPoint point});

/// The way of a trip so far, as far as I may see it.
final wayProvider = cachedReadBy<List<WayPoint>, String>(
  request: (ref, id) =>
      ReadRequest('${ref.watch(familyPathProvider)}/trips/$id/way'),
  decode: (json) => [
    for (final point in (json! as Json)['points'] as List? ?? const [])
      if (point case [final num at, final num lat, final num lng, ...])
        (
          at: DateTime.fromMillisecondsSinceEpoch((at * 1000).round()),
          point: GeoPoint(lat.toDouble(), lng.toDouble()),
        ),
  ],
  refreshOn: const {'trip.changed'},
);

/// The trip this phone's owner is on.
final myTripProvider = Provider.autoDispose<Trip?>((ref) {
  final myId = ref.watch(familyNowProvider)?.myId;
  return ref
      .watch(runningTripsProvider)
      .valueOrNull
      ?.value
      .firstWhereOrNull((trip) => trip.memberId == myId);
});

/// My own trips of the last weeks, the newest first: where to, and who could see me.
final myTripsProvider = cachedReadBy<List<Trip>, String>(
  request: (ref, myId) => ReadRequest(
    '${ref.watch(familyPathProvider)}/trips',
    query: {'memberId': myId},
  ),
  decode: (json) => readList(json, Trip.fromJson),
  refreshOn: const {'trip.changed'},
);
