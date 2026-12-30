import 'dart:async';

import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Everybody who is on the way and lets me see it.
class TripsScreen extends ConsumerWidget {
  const TripsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final trips = ref.watch(runningTripsProvider);
    final family = ref.watch(familyNowProvider);
    final isUnderway = ref.watch(myTripProvider) != null;
    return FbPage(
      title: l10n.tripsTitle,
      onRefresh: ref.read(runningTripsProvider.notifier).refresh,
      bottom: isUnderway
          ? null
          : FbButton(
              l10n.tripsSetOff,
              onPressed: () => unawaited(context.push(Links.setOff())),
            ),
      body: FbData(
        value: trips,
        onRetry: ref.read(runningTripsProvider.notifier).refresh,
        isEmpty: (trips) => trips.isEmpty,
        empty: FbEmpty(
          icon: FbIcons.path,
          title: l10n.tripsNone,
          body: l10n.tripsNoneBody,
        ),
        builder: (context, trips) => family == null
            ? const SizedBox.shrink()
            : TripRows(trips: trips, family: family),
      ),
    );
  }
}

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
      onTap: () => unawaited(context.push(Links.trip(trip.id))),
    );
  }
}
