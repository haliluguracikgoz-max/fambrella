import 'package:fambrella/core/map/fb_map.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../support/shots.dart';

/// Everything that can stand on the map. Look at `build/shots/map/_sheet.png`.
void main() {
  shotGroup('map', columns: 6);
  const looks = [Look.tr, Look.trDark];

  const center = GeoPoint(40.9985, 29.0420);
  const zoom = 14.0;
  final perPixel = Mercator.metresPerPixel(center.lat, zoom);

  /// The point that lies at [x], [y] on the picture.
  GeoPoint at(double x, double y) =>
      center.offset((400 - y) * perPixel, 0).offset((x - 180) * perPixel, 90);

  const names = [
    'Ayşe',
    'Mehmet',
    'Zeynep',
    'Can',
    'Nermin',
    'Kemal',
    'Elif',
    'Deniz',
    'Ömer',
    'Şule',
    'İpek',
    'Umut',
  ];
  var count = 0;
  MapPerson person(
    int who,
    GeoPoint at, {
    bool isLit = false,
    bool isFarAway = false,
    FbPersonState state = FbPersonState.ok,
    double? approximateRadiusM,
    double? accuracyM,
  }) => MapPerson(
    id: 'person-${count++}',
    at: at,
    name: names[who],
    colorIndex: who,
    isLit: isLit,
    isFarAway: isFarAway,
    state: state,
    approximateRadiusM: approximateRadiusM,
    accuracyM: accuracyM,
  );
  List<MapPerson> crowd(int many, GeoPoint at, {int from = 0}) => [
    for (var i = 0; i < many; i++) person((from + i) % names.length, at),
  ];

  void board(String name, List<MapItem> items) => shotWidget(
    'map',
    name,
    (context) => ProviderScope(
      child: FbMap(
        camera: const MapAt(center, zoom: zoom),
        items: items,
      ),
    ),
    looks: looks,
  );

  board('faces', [
    person(1, at(60, 110)),
    person(2, at(150, 110), isLit: true),
    person(3, at(240, 110), state: FbPersonState.sos),
    person(4, at(315, 110), isLit: true, state: FbPersonState.sos),
    person(5, at(60, 220), state: FbPersonState.phoneOff),
    person(5, at(150, 220), isLit: true, state: FbPersonState.phoneOff),
    person(1, at(270, 220), isLit: true, accuracyM: 45 * perPixel),
    // Together.
    ...crowd(2, at(80, 330), from: 4),
    ...crowd(3, at(240, 330), from: 2),
    ...crowd(4, at(80, 420)),
    ...crowd(12, at(240, 420)),
    // Somebody stands out.
    person(1, at(60, 530), isLit: true),
    ...crowd(1, at(60, 530), from: 4),
    person(1, at(200, 530), isLit: true),
    ...crowd(2, at(200, 530), from: 4),
    person(3, at(50, 630), state: FbPersonState.sos),
    ...crowd(2, at(50, 630), from: 4),
    person(1, at(200, 630), isLit: true),
    person(3, at(200, 630), state: FbPersonState.sos),
    ...crowd(4, at(200, 630), from: 4),
    // Close to each other, but with room enough.
    person(0, at(60, 730)),
    person(1, at(102, 730)),
    person(2, at(240, 730), isLit: true),
    person(3, at(288, 738)),
  ]);

  final way = [
    for (final (x, y) in const [
      (60.0, 620.0),
      (88.0, 580.0),
      (150.0, 590.0),
      (180.0, 520.0),
      (260.0, 500.0),
      (290.0, 560.0),
    ])
      at(x, y),
  ];
  board('areas and ways', [
    // Roughly here.
    person(4, at(110, 160), isLit: true, approximateRadiusM: 70 * perPixel),
    person(0, at(265, 170), approximateRadiusM: 60 * perPixel),
    // Who is at school.
    MapPlace(
      id: 'school',
      at: at(90, 360),
      name: 'Okul',
      radiusM: 60 * perPixel,
    ),
    person(2, at(66, 375)),
    person(3, at(120, 385)),
    // Where is work?
    MapPlace(
      id: 'work',
      at: at(280, 370),
      name: 'İş',
      radiusM: 62 * perPixel,
      icon: FbIcons.briefcase,
      isLit: true,
    ),
    // A day that ends where nothing more is known.
    MapLine(id: 'way', points: way),
    MapDot(id: 'end', at: way.last),
    MapPlace(id: 'start', at: way.first, name: 'Ev', icon: FbIcons.house),
    // A trip.
    MapLine(
      id: 'gone',
      points: [at(40, 690), at(80, 710), at(120, 730)],
      width: 3,
    ),
    MapLine(id: 'rest', points: [at(120, 730), at(300, 640)], dashed: true),
    MapPin(id: 'goal', at: at(300, 640), icon: FbIcons.mapPin),
    person(2, at(120, 730), isLit: true),
    MapLine(
      id: 'soft',
      points: [at(190, 760), at(250, 730), at(330, 750)],
      tone: MapTone.soft,
    ),
  ]);

  board('the family', [
    for (final (id, x, y, icon) in [
      ('home', 80.0, 230.0, FbIcons.house),
      ('school', 270.0, 330.0, FbIcons.graduationCap),
      ('gym', 100.0, 560.0, FbIcons.mapPin),
    ])
      MapPlace.quiet(id: id, at: at(x, y), name: id, icon: icon),
    ...crowd(2, at(80, 232)),
    person(2, at(200, 450)),
    person(5, const GeoPoint(38.42, 27.14), isFarAway: true),
    person(6, const GeoPoint(52.52, 13.405), isFarAway: true),
  ]);
}
