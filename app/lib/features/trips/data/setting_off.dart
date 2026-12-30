import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart' hide mergeSort;

/// Where to: a place of the family, or a point on the map.
@immutable
sealed class Destination {
  const Destination();

  /// As the server wants to have it.
  Json get json;
}

class ToPlace extends Destination {
  const ToPlace(this.id);

  final String id;

  @override
  Json get json => {'placeId': id};

  @override
  bool operator ==(Object other) => other is ToPlace && other.id == id;

  @override
  int get hashCode => id.hashCode;
}

class ToPoint extends Destination {
  const ToPoint(this.at);

  final GeoPoint at;

  @override
  Json get json => {'lat': at.lat, 'lng': at.lng};

  @override
  bool operator ==(Object other) => other is ToPoint && other.at == at;

  @override
  int get hashCode => at.hashCode;
}

/// When I would be there if I left now. Null when nobody can say, which is no reason to
/// stay: then no time stands beside the place.
final arrivalProvider = FutureProvider.autoDispose
    .family<DateTime?, Destination>((ref, destination) async {
      // Whoever thinks about it for longer leaves later.
      final again = Timer(const Duration(minutes: 2), ref.invalidateSelf);
      ref.onDispose(again.cancel);
      DateTime? etaAt;
      await quietly(() async {
        final answer = await ref.read(apiProvider).post(
          '${ref.read(familyPathProvider)}/trips/estimate',
          {'dest': destination.json},
        );
        etaAt = (answer! as Json).timeOrNull('etaAt');
      });
      return etaAt;
    });

/// What is chosen already when the page opens: like the last time.
@immutable
class Habit {
  const Habit({
    this.placeId,
    this.followerIds = const {},
    this.placeIds = const [],
  });

  /// Somebody goes to the same places at the same time of the day, and is seen by the
  /// same people. [offered]: where one could go from here. [others]: the family without
  /// me.
  factory Habit.from(
    List<Trip> trips, {
    required DateTime now,
    required Set<String> offered,
    required Iterable<Member> others,
    required List<String> closeContactIds,
  }) {
    final there = {for (final member in others) member.id};
    final last = trips.firstOrNull?.followerIds.toSet().intersection(there);
    return Habit(
      placeId: trips
          .firstWhereOrNull(
            (trip) =>
                offered.contains(trip.goal.placeId) &&
                _apart(trip.startedAt, now) <= _sameHour,
          )
          ?.goal
          .placeId,
      followerIds: last != null && last.isNotEmpty
          ? last
          : closeContactIds.toSet().intersection(there),
      placeIds: {for (final trip in trips) ?trip.goal.placeId}.toList(),
    );
  }

  final String? placeId;
  final Set<String> followerIds;

  /// Where I went, the last one first.
  final List<String> placeIds;

  /// What is most likely stands on top: [first], where I went lately, then the others as
  /// they are.
  List<Place> sort(List<Place> places, {String? first}) {
    int rank(Place place) => switch (placeIds.indexOf(place.id)) {
      _ when place.id == first => -1,
      -1 => placeIds.length,
      final index => index,
    };
    // Keeps the order of those with the same rank.
    final sorted = [...places];
    mergeSort(sorted, compare: (a, b) => rank(a).compareTo(rank(b)));
    return sorted;
  }

  static const _sameHour = Duration(minutes: 90);

  /// How far two times of the day are apart, across midnight too.
  static Duration _apart(DateTime one, DateTime two) {
    final a = one.toLocal();
    final b = two.toLocal();
    final minutes = ((a.hour - b.hour) * 60 + a.minute - b.minute).abs();
    return Duration(minutes: minutes > 720 ? 1440 - minutes : minutes);
  }
}

/// Longer trips have no time: nobody would notice for half a day that somebody is late.
const longestTrip = Duration(hours: 12);
