import 'package:fambrella/modules/modules.dart';

extension PlaceList on List<Place> {
  Place? withId(String id) {
    for (final place in this) {
      if (place.id == id) return place;
    }
    return null;
  }

  /// Also in the place of the same one as it was before.
  List<Place> withPlace(Place place) => [...without(place.id), place];

  List<Place> without(String id) => [
    for (final place in this)
      if (place.id != id) place,
  ];
}
