import 'dart:async';

import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/features/trips/ui/trip_rows.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A trip that is going on, on one line above the map: who, and when they will be there.
class TripBanner extends ConsumerWidget {
  const TripBanner(this.trips, {super.key});

  final List<Trip> trips;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final family = ref.watch(familyNowProvider);
    if (family == null) return const SizedBox.shrink();
    final people = [for (final trip in trips) ?family.member(trip.memberId)];
    if (people.isEmpty) return const SizedBox.shrink();
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: FbRadius.cardAll,
        boxShadow: [fbShadow(context)],
      ),
      child: FbTap(
        // On the dark map `card` is hardly to be seen.
        color: c.isDark ? c.line : c.card,
        borderRadius: FbRadius.cardAll,
        onTap: () => people.length > 1
            ? unawaited(_showAll(context, family))
            : unawaited(context.push(Links.trip(trips.first.id))),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: FbSpace.item,
              vertical: 10,
            ),
            child: Row(
              spacing: FbSpace.item,
              children: [
                ExcludeSemantics(
                  child: FbAvatarStack(
                    size: 36,
                    max: 3,
                    people: [
                      for (final one in people)
                        (
                          name: one.name,
                          colorIndex: one.colorIndex,
                          photoUrl: one.photoUrl,
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: FbLiveBuilder(
                    builder: (context) => Text(
                      _words(context, ref, family, people),
                      style: context.type.label,
                    ),
                  ),
                ),
                Icon(FbIcons.caretRight, size: 16, color: c.inkSoft),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _words(
    BuildContext context,
    WidgetRef ref,
    FamilyState family,
    List<Member> people,
  ) {
    if (people.length > 1) {
      return context.l10n.tripsManyOnTheWay(n: people.length);
    }
    final trip = trips.first;
    return family.isMe(people.single)
        ? context.format.myTripBanner(trip)
        : context.format.tripBanner(
            trip,
            people.single,
            question: questionOf(ref, trip),
          );
  }

  Future<void> _showAll(BuildContext context, FamilyState family) =>
      showFbSheet<void>(
        context,
        builder: (context) => FbSheet(
          title: context.l10n.tripsManyOnTheWay(n: trips.length),
          children: [TripRows(trips: trips, family: family)],
        ),
      );
}

/// The question whether they are well, once it was asked.
Checkin? questionOf(WidgetRef ref, Trip trip) => switch (trip.checkinId) {
  final id? => ref.watch(checkinProvider(id)).valueOrNull?.value,
  null => null,
};
