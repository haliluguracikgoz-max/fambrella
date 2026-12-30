import '../../support/app.dart';

/// A trip as the server sends it: Mehmet has been on his way home for half an hour, Ayşe
/// and Zeynep see him. [started], [awaited], [ended] and [silent] are "ago"; [eta] is
/// from now.
Json tripJson({
  String id = 'trip',
  String who = 'mehmet',
  String? place = 'home',
  String name = 'Ev',
  String kind = 'home',
  GeoPoint at = const GeoPoint(40.9836, 29.0268),
  List<String> followers = const ['ayse', 'zeynep'],
  String status = 'active',
  Duration started = const Duration(minutes: 30),
  Duration? due,
  Duration? awaited,
  Duration? eta = const Duration(minutes: 19),
  num? remaining = 6000,
  Duration? silent,
  String? checkin,
  Duration? ended,
  String? endedBy,
}) => {
  'id': id,
  'memberId': who,
  'dest': {
    'placeId': place,
    'name': name,
    'kind': kind,
    'lat': at.lat,
    'lng': at.lng,
    'radiusM': 150,
  },
  'followerIds': followers,
  'status': status,
  'startedAt': ago(started),
  'dueAt': due == null ? null : ago(-due),
  'awaitedAt': awaited == null ? null : ago(awaited),
  'etaAt': eta == null ? null : ago(-eta),
  'remainingM': remaining,
  'silentSince': silent == null ? null : ago(silent),
  'checkinId': checkin,
  'endedAt': ended == null ? null : ago(ended),
  'endedBy': endedBy,
};

/// The way of Mehmet from the bridge to where he is.
const mehmetsWay = [
  GeoPoint(41.0689, 29.0142),
  GeoPoint(41.0634, 29.0171),
  GeoPoint(41.0571, 29.0233),
  GeoPoint(41.0519, 29.0262),
  GeoPoint(41.0462, 29.0304),
];

extension TripsServer on FakeServer {
  /// These are all the trips there are. The [way] is that of each of them.
  void trips(List<Json> trips, {List<GeoPoint> way = mehmetsWay}) {
    on('GET $familyPath/trips', (request) {
      final (who, status) = (
        request.query['memberId'],
        request.query['status'],
      );
      return listToJson([
        for (final trip in trips)
          if ((who == null || trip['memberId'] == who) &&
              (status == null ||
                  const ['active', 'late'].contains(trip['status'])))
            trip,
      ]);
    });
    for (final trip in trips) {
      final path = '$familyPath/trips/${trip['id']}';
      answer('GET $path', trip);
      answer('GET $path/way', {
        'points': [
          for (final (i, at) in way.indexed)
            [
              shotTime
                      .subtract(Duration(minutes: 5 * (way.length - i)))
                      .millisecondsSinceEpoch ~/
                  1000,
              at.lat,
              at.lng,
              12,
            ],
        ],
      });
    }
  }
}
