import '../../support/app.dart';

/// Days as `GET /members/:id/history` answers them. Everybody and everything is made up.
///
/// ```dart
/// final day = Recorded(yesterday)
///   ..stay('00:00', '08:12', at: home, place: homePlace)
///   ..move('08:12', '09:04', 6900, 'vehicle', ferry);
/// ```
class Recorded {
  Recorded(this.day, {DateTime? availableFrom})
    : _availableFrom = availableFrom ?? firstKept;

  final DateTime day;
  final DateTime _availableFrom;
  final _stays = <Json>[];
  final _moves = <Json>[];
  final _points = <List<num>>[];

  void stay(
    String from,
    String to, {
    required GeoPoint at,
    (String id, String name, String kind)? place,
  }) {
    _stays.add({
      'from': timeToJson(_time(from)),
      'to': timeToJson(_time(to)),
      'lat': at.lat,
      'lng': at.lng,
      'place': place == null
          ? null
          : {'id': place.$1, 'name': place.$2, 'kind': place.$3},
    });
    _point(_time(from), at);
    _point(_time(to), at);
  }

  /// [way] in points of equal time.
  void move(
    String from,
    String to,
    int distanceM,
    String motion,
    List<GeoPoint> way,
  ) {
    final (start, end) = (_time(from), _time(to));
    _moves.add({
      'from': timeToJson(start),
      'to': timeToJson(end),
      'distanceM': distanceM,
      'motion': motion,
    });
    for (final (i, at) in way.indexed) {
      _point(start.add(end.difference(start) * i ~/ (way.length - 1)), at);
    }
  }

  Json get json => {
    'day': dayToJson(day),
    'points': _points,
    'stays': _stays,
    'moves': _moves,
    'availableFrom': dayToJson(_availableFrom),
  };

  HistoryDay get decoded => HistoryDay.fromJson(json);

  void _point(DateTime at, GeoPoint point) => _points.add([
    at.millisecondsSinceEpoch ~/ 1000,
    point.lat,
    point.lng,
    12,
  ]);

  DateTime _time(String text) {
    final [hour, minute] = text.split(':').map(int.parse).toList();
    return DateTime(day.year, day.month, day.day, hour, minute);
  }
}

final todayDay = DateTime(shotTime.year, shotTime.month, shotTime.day);
final yesterday = DateTime(shotTime.year, shotTime.month, shotTime.day - 1);

/// Thirty days are kept, today is one of them.
final firstKept = DateTime(shotTime.year, shotTime.month, shotTime.day - 29);

const homePlace = ('home', 'Ev', 'home');
const workPlace = ('work', 'İş', 'work');
const schoolPlace = ('school', 'Okul', 'school');

const homeAt = GeoPoint(40.9836, 29.0268);
const workAt = GeoPoint(41.0372, 28.9774);
const schoolAt = GeoPoint(41.0025, 29.0447);

/// Down to the ferry, over the water and up the hill.
const toWork = [
  homeAt,
  GeoPoint(40.9905, 29.0246),
  GeoPoint(40.9958, 29.0220),
  GeoPoint(40.9972, 29.0080),
  GeoPoint(41.0068, 28.9935),
  GeoPoint(41.0200, 28.9800),
  GeoPoint(41.0282, 28.9738),
  workAt,
];

/// Work, on foot to the bridge. Then the phone says nothing for a quarter of an hour.
const toTheBridge = [
  workAt,
  GeoPoint(41.0334, 28.9726),
  GeoPoint(41.0288, 28.9705),
  GeoPoint(41.0238, 28.9712),
  GeoPoint(41.0204, 28.9748),
];

const fromTheStation = [
  GeoPoint(41.0052, 29.0334),
  GeoPoint(40.9985, 29.0310),
  GeoPoint(40.9930, 29.0318),
  GeoPoint(40.9882, 29.0290),
  homeAt,
];

/// To work and back. Nobody knows how he came from the bridge to the other side.
Recorded mehmetYesterday({DateTime? availableFrom}) =>
    Recorded(yesterday, availableFrom: availableFrom)
      ..stay('00:00', '08:12', at: homeAt, place: homePlace)
      ..move('08:12', '09:04', 6900, 'vehicle', toWork)
      ..stay('09:04', '17:38', at: workAt, place: workPlace)
      ..move('17:38', '17:56', 1200, 'walking', toTheBridge)
      ..move('18:12', '18:41', 3400, 'vehicle', fromTheStation)
      ..stay('18:41', '24:00', at: homeAt, place: homePlace);

/// This morning, still on the way.
Recorded mehmetToday({DateTime? availableFrom}) =>
    Recorded(todayDay, availableFrom: availableFrom)
      ..stay('00:00', '08:36', at: homeAt, place: homePlace)
      ..move('08:36', '08:49', 900, 'walking', toWork.sublist(0, 3))
      ..stay('08:49', '09:18', at: toWork[2])
      ..move('09:18', '09:41', 4100, 'vehicle', toWork.sublist(2, 6));

/// On foot to the ferry, over the water, on foot up the hill, without a stay between.
Recorded onFootAndByFerry() => Recorded(yesterday)
  ..stay('00:00', '08:12', at: homeAt, place: homePlace)
  ..move('08:12', '08:33', 1400, 'walking', toWork.sublist(0, 3))
  ..move('08:33', '08:55', 4600, 'vehicle', toWork.sublist(2, 7))
  ..move('08:55', '09:10', 1000, 'walking', toWork.sublist(6))
  ..stay('09:10', '24:00', at: workAt, place: workPlace);

/// Nothing was recorded.
Json emptyDay(DateTime day, {DateTime? availableFrom}) =>
    Recorded(day, availableFrom: availableFrom).json;

/// Teaches the server the days of [memberId]; a day it does not know is empty.
void teachDays(TestApp app, String memberId, List<Json> days) =>
    app.server.on('GET $familyPath/members/$memberId/history', (request) {
      final wanted = request.query['day'];
      return days.firstWhere(
        (day) => day['day'] == wanted,
        orElse: () => {
          ...days.first,
          'day': wanted,
          'points': <Object>[],
          'stays': <Object>[],
          'moves': <Object>[],
        },
      );
    });
