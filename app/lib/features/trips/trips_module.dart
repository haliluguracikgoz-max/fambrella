import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/data/trip_words.dart';
import 'package:fambrella/features/trips/ui/set_off_screen.dart';
import 'package:fambrella/features/trips/ui/trip_banner.dart';
import 'package:fambrella/features/trips/ui/trip_card.dart';
import 'package:fambrella/features/trips/ui/trip_map.dart';
import 'package:fambrella/features/trips/ui/trip_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "I am on my way": who may see it, and when somebody should arrive.
final tripsModule = FeatureModule(
  name: 'trips',
  routes: [
    GoRoute(
      // Before the page with an id.
      path: Links.setOff(),
      builder: (_, state) =>
          SetOffScreen(placeId: state.uri.queryParameters['place']),
    ),
    GoRoute(
      path: '/trips/:id',
      builder: (_, state) => TripScreen(id: state.pathParameters['id']!),
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 10,
      icon: FbIcons.path,
      label: (l) => l.tripsSetOff,
      isVisible: (family, member) => family.isMe(member),
      onPressed: (context, _, _) => unawaited(context.push(Links.setOff())),
    ),
  ],
  personHeadline: (context, ref, member) {
    final trip = _tripOf(ref, member.id);
    if (trip == null) return null;
    final words = context.format.trip(
      trip,
      member,
      family: ref.watch(familyNowProvider),
      question: questionOf(ref, trip),
      seenAt: ref
          .watch(locationsProvider)
          .valueOrNull
          ?.value[member.id]
          ?.point
          .at,
    );
    return PersonHeadline(
      title: words.title,
      line: words.line,
      rank: 10,
      link: Links.trip(trip.id),
    );
  },
  personCard: (context, ref, member) {
    final trip = ref.watch(myTripProvider);
    if (trip == null || trip.memberId != member.id) return null;
    final card = MyTripCard(trip, end: 52);
    return askedOfMe(ref, trip) == null ? card : SunCard(child: card);
  },
  homeBanners: (ref) {
    final lit = ref.watch(litMemberProvider);
    // The sheet of whoever is lit says it already.
    final trips = [
      for (final trip in _running(ref))
        if (trip.memberId != lit) trip,
    ];
    if (trips.isEmpty) return const [];
    final (urgent, calm) = (
      [...trips.where((trip) => _needsSomebody(ref, trip))],
      [...trips.whereNot((trip) => _needsSomebody(ref, trip))],
    );
    return [
      for (final trip in urgent)
        HomeBanner(
          id: 'trip-${trip.id}',
          priority: HomeBannerPriority.question,
          at: trip.awaitedAt,
          builder: (_) => TripBanner([trip]),
        ),
      if (calm.isNotEmpty)
        HomeBanner(
          id: 'trips',
          priority: HomeBannerPriority.running,
          at: calm.first.startedAt,
          builder: (_) => TripBanner(calm),
        ),
    ];
  },
  questionsAtHome: (ref) {
    final lit = ref.watch(litMemberProvider);
    final mine = ref.watch(myTripProvider);
    return {
      for (final trip in _running(ref))
        // My sheet asks me with both answers, and whoever needs somebody has a line.
        if (trip.id == mine?.id
            ? trip.memberId == lit && askedOfMe(ref, trip) != null
            : trip.memberId != lit && _needsSomebody(ref, trip))
          ?trip.checkinId,
    };
  },
  mapLayer: (context, ref) {
    final lit = ref.watch(litMemberProvider);
    final trip = lit == null ? null : _tripOf(ref, lit);
    if (trip == null) return const [];
    final way = ref.watch(wayProvider(trip.id)).valueOrNull?.value ?? const [];
    final known = ref.watch(locationsProvider).valueOrNull?.value[lit!];
    return tripOnMap(
      context,
      trip: trip,
      way: [for (final spot in way) spot.point],
      at: known == null || known.approximate ? null : known.at,
    );
  },
  today: TodaySource(
    items: (context, ref) {
      final family = ref.watch(familyNowProvider);
      return TodayItems.from(
        ref.watch(runningTripsProvider),
        (trips) => [
          for (final trip in trips)
            if (family?.member(trip.memberId) case final traveller?)
              TodayItem(
                id: 'trip-${trip.id}',
                status: TodayStatus.running,
                icon: FbIcons.path,
                title: family!.isMe(traveller)
                    ? context.format.myTripBanner(trip)
                    : context.format.tripBanner(
                        trip,
                        traveller,
                        question: questionOf(ref, trip),
                      ),
                onTap: () => unawaited(context.push(Links.trip(trip.id))),
              ),
        ],
        refresh: () => ref.read(runningTripsProvider.notifier).refresh(),
      );
    },
  ),
);

List<Trip> _running(WidgetRef ref) =>
    ref.watch(runningTripsProvider).valueOrNull?.value ?? const [];

Trip? _tripOf(WidgetRef ref, String memberId) =>
    _running(ref).firstWhereOrNull((trip) => trip.memberId == memberId);

/// They did not answer in time or asked for help. Such a trip has a line of its own.
bool _needsSomebody(WidgetRef ref, Trip trip) {
  final question = questionOf(ref, trip);
  return question != null &&
      (question.isCallForHelp ||
          question.isOpen && question.hasTaken(CheckinStep.close));
}
