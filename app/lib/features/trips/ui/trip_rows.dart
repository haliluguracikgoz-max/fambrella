import 'dart:async';

import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One row per trip.
class TripRows extends ConsumerWidget {
  const TripRows({required this.trips, required this.family, super.key});

  final List<Trip> trips;
  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) => FbLiveBuilder(
    builder: (context) => FbGroup.people(
      children: [
        for (final trip in trips)
          if (family.member(trip.memberId) case final traveller?)
            _row(context, ref, trip, traveller),
      ],
    ),
  );

  Widget _row(
    BuildContext context,
    WidgetRef ref,
    Trip trip,
    Member traveller,
  ) {
    final format = context.format;
    final id = trip.checkinId;
    final words = family.isMe(traveller)
        ? (
            title: format.myTripBanner(trip),
            line: format.place(trip.goal.name, trip.goal.kind),
          )
        : format.trip(
            trip,
            traveller,
            family: family,
            question: id == null
                ? null
                : ref.watch(checkinProvider(id)).valueOrNull?.value,
          );
    return FbRow(
      leading: MemberAvatar(traveller),
      title: words.title,
      subtitle: words.line,
      arrow: true,
      onTap: () => unawaited(context.push(Links.trip(trip.id))),
    );
  }
}
