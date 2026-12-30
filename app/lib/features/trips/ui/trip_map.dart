import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// [way] as the server knows it, and what has come in [since].
List<WayPoint> withNewer(List<WayPoint> way, List<WayPoint> since) => [
  ...way,
  for (final spot in since)
    if (way.isEmpty || spot.at.isAfter(way.last.at)) spot,
];

/// The way so far as a line. What remains is dotted and straight: we know the direction
/// and not the route, and do not pretend otherwise. The map says the same as the words:
/// whoever has arrived stands at the goal, also when no position said so.
List<MapItem> tripOnMap(
  BuildContext context, {
  required Trip trip,
  required List<GeoPoint> way,
  required GeoPoint? at,
  Member? traveller,
}) {
  final goal = trip.goal;
  final isThere = trip.status == TripStatus.arrived;
  final spot = isThere ? goal.at : at;
  final line = [...way, if (spot != null && spot != way.lastOrNull) spot];
  return [
    if (line.length > 1)
      MapLine(id: 'trip-way-${trip.id}', points: line, width: 3),
    if (trip.isRunning && spot != null)
      MapLine(
        id: 'trip-rest-${trip.id}',
        points: [spot, goal.at],
        width: 3,
        dashed: true,
      ),
    if (!isThere || traveller == null)
      MapPin(id: 'trip-goal-${trip.id}', at: goal.at, icon: goal.kind.icon),
    if (spot != null && traveller != null)
      MapPerson(
        id: traveller.id,
        at: spot,
        name: traveller.name,
        colorIndex: traveller.colorIndex,
        photoUrl: traveller.photoUrl,
        // Afterwards it is about where the trip ended and not about the phone now.
        state: !trip.isRunning
            ? FbPersonState.ok
            : trip.silentSince != null
            ? FbPersonState.noSignal
            : traveller.avatarState,
        isLit: trip.isRunning || isThere,
      ),
  ];
}
