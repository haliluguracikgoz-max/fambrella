import '../../support/app.dart';
import '../history/days.dart';

/// Wednesday as the family has had it so far, for home and its pictures.
void teachToday(TestApp app) {
  final days = {
    'mehmet': mehmetToday(),
    'zeynep': Recorded(todayDay)
      ..stay('00:00', '08:02', at: homeAt, place: homePlace)
      ..move('08:02', '08:24', 2600, 'walking', const [homeAt, schoolAt])
      ..stay('08:24', '09:41', at: schoolAt, place: schoolPlace),
    'ayse': Recorded(todayDay)
      ..stay('00:00', '08:10', at: homeAt, place: homePlace)
      ..move('08:10', '08:52', 11800, 'vehicle', [homeAt, positions['ayse']!])
      ..stay(
        '08:52',
        '09:41',
        at: positions['ayse']!,
        place: const ('office', 'Ofis', 'work'),
      ),
    'nermin': Recorded(todayDay)
      ..stay(
        '00:00',
        '09:41',
        at: positions['nermin']!,
        place: const ('grandparents', 'Üsküdar', 'other'),
      ),
    'kemal': Recorded(todayDay)
      ..stay('00:00', '06:51', at: positions['kemal']!),
    'uroma': Recorded(todayDay)
      ..stay(
        '00:00',
        '09:41',
        at: positions['uroma']!,
        place: const ('grandparents', 'Üsküdar', 'other'),
      ),
  };
  for (final MapEntry(key: id, value: day) in days.entries) {
    teachDays(app, id, [day.json]);
  }
}

/// Changes what the phones of the family say: `{'can': presenceJson('sos')}`.
void teachPhones(
  TestApp app,
  Map<String, Json> phones, {
  Iterable<String> who = everybody,
  List<Json> invited = const [],
}) => app.server.answer(
  'GET $familyPath',
  familyJson(
    who: who,
    change: {
      for (final MapEntry(key: id, value: presence) in phones.entries)
        id: {'presence': presence},
    },
    invited: invited,
  ),
);

/// The answer about where everybody is, with somebody else in another place.
Json locationsWith(Map<String, GeoPoint> moved, {Iterable<String>? who}) {
  final json = locationsJson(who: who ?? everybody);
  for (final item in (json['items'] as List).cast<Json>()) {
    if (moved[item['memberId']] case final at?) {
      item['point'] = {...item['point'] as Json, 'lat': at.lat, 'lng': at.lng};
    }
  }
  return json;
}
