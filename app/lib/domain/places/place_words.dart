import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/domain/places/place_kind.dart';
import 'package:fambrella/domain/places/places.dart';

/// Home, school and work in all languages, because a family may use the app in several.
final _ours = {
  for (final language in FbLanguage.values)
    ...switch (FbFormat(language).l10n) {
      final l10n => {
        l10n.corePlaceHome,
        l10n.corePlaceSchool,
        l10n.corePlaceWork,
      },
    },
};

/// Whether a place is still called the way we called it. Only then there is a sentence
/// about it, because a name of the family never meets a suffix.
bool isOurWord(String name) => _ours.contains(name);

extension PlaceWords on FbFormat {
  /// The name as the family wrote it. Our own words are read in the language of whoever
  /// reads them.
  String place(String name, PlaceKind kind) => switch (kind) {
    PlaceKind.home when isOurWord(name) => l10n.corePlaceHome,
    PlaceKind.school when isOurWord(name) => l10n.corePlaceSchool,
    PlaceKind.work when isOurWord(name) => l10n.corePlaceWork,
    _ => isolate(name),
  };

  /// "Evden 1,2 km" for a spot without a name. Null as long as nobody has named a home.
  String? fromHome(GeoPoint at, List<Place> places) {
    final distances = [
      for (final place in places)
        if (place.kind == PlaceKind.home) place.at.distanceTo(at),
    ]..sort();
    return distances.isEmpty
        ? null
        : l10n.coreFromHome(distance: distance(distances.first));
  }
}
