import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

/// A place the family has named. Several features need them, so they are read here;
/// only the feature `places` changes them.
@immutable
class Place {
  const Place({
    required this.id,
    required this.name,
    required this.kind,
    required this.at,
    required this.radiusM,
  });

  factory Place.fromJson(Json json) => Place(
    id: json.str('id'),
    name: json.str('name'),
    kind: json.choice('kind', PlaceKind.values, or: PlaceKind.other),
    at: GeoPoint(json.number('lat'), json.number('lng')),
    radiusM: json.number('radiusM'),
  );

  final String id;
  final String name;
  final PlaceKind kind;
  final GeoPoint at;
  final double radiusM;
}

final placesProvider = cachedRead<List<Place>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/places'),
  decode: (json) => readList(json, Place.fromJson),
  refreshOn: const {'place.changed'},
);
