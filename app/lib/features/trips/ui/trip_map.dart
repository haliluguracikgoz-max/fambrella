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
/// and not the route, and do not pretend otherwise.
List<MapItem> tripOnMap(
  BuildContext context, {
  required Trip trip,
  required List<GeoPoint> way,
  required GeoPoint? at,
  Member? traveller,
}) => [
  if (way.length > 1 || (way.isNotEmpty && at != null))
    MapLine(
      id: 'trip-way-${trip.id}',
      points: [...way, if (at != null && at != way.last) at],
      width: 3,
    ),
  if (trip.isRunning && at != null)
    MapLine(
      id: 'trip-rest-${trip.id}',
      points: [at, trip.goal.at],
      width: 3,
      dashed: true,
    ),
  MapPin(
    id: 'trip-goal-${trip.id}',
    at: trip.goal.at,
    icon: trip.goal.kind.icon,
  ),
  if (at != null && traveller != null && trip.isRunning)
    MapPerson(
      id: traveller.id,
      at: at,
      name: traveller.name,
      colorIndex: traveller.colorIndex,
      photoUrl: traveller.photoUrl,
      state: traveller.avatarState,
      isLit: true,
    ),
];
