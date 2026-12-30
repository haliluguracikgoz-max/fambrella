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

/// "Çamlıca" stands behind "Cami" and before "Dede", not behind "Zeytinburnu". Every
/// letter with a mark stands behind the one without.
String _sortKey(String name) => name.toLowerCase().replaceAllMapped(
  RegExp('[^a-z0-9 ]'),
  (letter) => switch (letter[0]!) {
    'ç' => 'c~',
    'ğ' => 'g~',
    'ı' => 'h~',
    'ö' || 'ô' || 'ó' || 'õ' => 'o~',
    'ş' => 's~',
    'ü' || 'ú' || 'û' => 'u~',
    'à' || 'á' || 'â' || 'ã' || 'ä' => 'a~',
    'è' || 'é' || 'ê' || 'ë' => 'e~',
    'í' || 'î' || 'ï' => 'i~',
    'ñ' => 'n~',
    'ß' => 'ss',
    // "İ" becomes an "i" with a dot of its own.
    '\u0307' => '',
    final other => other,
  },
);

extension PlaceWords on FbFormat {
  /// The name as the family wrote it. Our own words are read in the language of whoever
  /// reads them.
  String place(String name, PlaceKind kind) => switch (kind) {
    PlaceKind.home when isOurWord(name) => l10n.corePlaceHome,
    PlaceKind.school when isOurWord(name) => l10n.corePlaceSchool,
    PlaceKind.work when isOurWord(name) => l10n.corePlaceWork,
    _ => isolate(name),
  };

  /// Home, school, work, then the others by name, as the reader reads them.
  List<Place> placesInOrder(Iterable<Place> places) {
    final keys = {
      for (final place in places)
        place: _sortKey(this.place(place.name, place.kind)),
    };
    return keys.keys.toList()..sort((a, b) {
      final byKind = a.kind.index.compareTo(b.kind.index);
      return byKind != 0 ? byKind : keys[a]!.compareTo(keys[b]!);
    });
  }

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
