import 'package:fambrella/modules/modules.dart';

import 'shots.dart' show shotTime;

/// The family in every picture and most tests. All of them are made up.
///
/// | id | | role | how it goes on Wednesday, 30 December 2026, 09:41 |
/// |---|---|---|---|
/// | `ayse` | the person who uses this phone | owner | in the office since 08:52 |
/// | `mehmet` | her husband | admin | on his way, seen a minute ago |
/// | `zeynep` | daughter, 16 | child | at school since 08:24 |
/// | `can` | son, 14 | child | at school, battery 12 % |
/// | `nermin` | her mother | elder | at home since yesterday, charging |
/// | `kemal` | her father | elder | phone unreachable for almost three hours |
///
/// Some features need one more person: Elif, who helps Nermin (caregiver).
const familyId = 'yilmaz';

/// The beginning of nearly every address on the server.
const familyPath = '/families/$familyId';

const familyName = 'Yılmaz ailesi';

const everybody = ['ayse', 'mehmet', 'zeynep', 'can', 'nermin', 'kemal'];

/// 09:41 minus [back].
String ago(Duration back) => timeToJson(shotTime.subtract(back));

/// A time of today: `today(18, 30)`.
String today(int hour, [int minute = 0]) => timeToJson(
  DateTime(shotTime.year, shotTime.month, shotTime.day, hour, minute),
);

Json userJson({String id = 'ayse'}) => {
  'id': 'user-$id',
  'email': '$id@example.com',
  'displayName': _people[id]!.$1,
  'phone': _phone(id),
  'lang': 'tr',
  'timezone': 'Europe/Istanbul',
  'avatar': {'photoUrl': null},
  'createdAt': '2026-03-01T09:00:00.000Z',
  'consents': {
    'terms': {'version': '2026-12-30', 'at': '2026-03-01T09:00:00.000Z'},
    'health': {'version': '2026-12-30', 'at': '2026-03-01T09:05:00.000Z'},
  },
};

Json membershipJson({String me = 'ayse'}) => {
  'family': {'id': familyId, 'name': familyName, 'plan': 'free'},
  'memberId': me,
  'role': _people[me]!.$3.wire,
};

/// The answer to `GET /families/yilmaz`. [me] uses the phone; [change] replaces parts
/// of a member: `familyJson(change: {'mehmet': {'presence': presenceJson('sos')}})`.
Json familyJson({
  String me = 'ayse',
  Iterable<String> who = everybody,
  Map<String, Json> change = const {},
  List<Json> invited = const [],
}) => {
  'family': {
    'id': familyId,
    'name': familyName,
    'plan': 'free',
    'planUntil': null,
  },
  'me': me,
  'members': [
    for (final id in who) {...memberJson(id), ...?change[id]},
    ...invited,
  ],
};

Json memberJson(String id) {
  final (name, relation, role) = _people[id]!;
  return {
    'id': id,
    'userId': 'user-$id',
    'status': 'active',
    'displayName': name,
    'relation': relation,
    'role': role.wire,
    'colorIndex': _people.keys.toList().indexOf(id),
    'phone': _phone(id),
    'avatar': {'photoUrl': null},
    'simpleMode': false,
    'closeContactIds': id == 'ayse' ? ['mehmet'] : ['ayse'],
    'joinedAt': '2026-03-01T09:00:00.000Z',
    'presence': _presence(id),
  };
}

/// Somebody who has not joined yet.
Json invitedJson(String name, {Role role = Role.adult}) => {
  ...memberJson('elif'),
  'id': 'invited-${name.toLowerCase()}',
  'userId': null,
  'status': 'invited',
  'displayName': name,
  'relation': null,
  'role': role.wire,
  'phone': null,
  'presence': null,
};

/// How a phone is doing. [state] as on the wire: `ok`, `low_battery`, `unreachable`,
/// `off`, `sos`. [place] is one of the ids of [placesJson].
Json presenceJson(
  String state, {
  Duration seen = const Duration(minutes: 1),
  int battery = 64,
  bool charging = false,
  String ringer = 'normal',
  String? place,
  Duration since = const Duration(hours: 1),
}) => {
  'state': state,
  'lastSeenAt': ago(seen),
  'battery': {'pct': battery, 'charging': charging},
  'ringer': ringer,
  'place': place == null
      ? null
      : {
          'id': place,
          'name': _places[place]!.$1,
          'kind': _places[place]!.$2,
          'since': ago(since),
        },
};

/// The answer to `GET /families/yilmaz/places`.
Json placesJson() => listToJson([
  for (final MapEntry(:key, value: (name, kind, at, radius)) in _places.entries)
    {
      'id': key,
      'name': name,
      'kind': kind,
      'lat': at.lat,
      'lng': at.lng,
      'radiusM': radius,
      'createdBy': 'ayse',
    },
]);

/// The answer to `GET /families/yilmaz/locations`. [hidden] people are not in it:
/// `{'zeynep': 'them'}`. [approximate] ones have a radius in metres.
Json locationsJson({
  Map<String, String> hidden = const {},
  Map<String, double> approximate = const {},
}) => {
  'items': [
    for (final MapEntry(key: id, value: at) in positions.entries)
      if (!hidden.containsKey(id))
        {
          'memberId': id,
          'point': {
            'at': _presence(id)['lastSeenAt'],
            'lat': at.lat,
            'lng': at.lng,
            'accuracy': 14.0,
            'motion': id == 'mehmet' ? 'vehicle' : 'still',
            'source': id == 'mehmet' ? 'moving' : 'still',
            'mock': false,
          },
          'approximate': approximate.containsKey(id),
          'radiusM': approximate[id],
        },
  ],
  'hidden': [
    for (final MapEntry(key: id, value: reason) in hidden.entries)
      {'memberId': id, 'reason': reason},
  ],
};

/// The answer to `GET /families/yilmaz/shares`: everybody sees everybody.
/// Everybody shares exactly. With [answers] only those are chosen and everything else is
/// off, as it is after joining.
Json sharesJson({Map<String, String>? answers}) => listToJson([
  for (final id in everybody)
    if (id != 'ayse')
      {
        'memberId': id,
        'mine': {
          'mode': answers == null ? 'precise' : answers[id] ?? 'off',
          'chosen': answers?.containsKey(id) ?? true,
          'temp': null,
        },
        'theirs': {'mode': 'precise'},
        'visible': answers == null || (answers[id] ?? 'off') != 'off',
      },
]);

/// Where they are, all in Istanbul.
const positions = {
  'ayse': GeoPoint(41.0777, 29.0128),
  'mehmet': GeoPoint(41.0462, 29.0304),
  'zeynep': GeoPoint(41.0025, 29.0447),
  'can': GeoPoint(40.9712, 29.0561),
  'nermin': GeoPoint(41.0245, 29.0153),
  'kemal': GeoPoint(41.0428, 28.9874),
};

const _people = {
  'ayse': ('Ayşe', 'Anne', Role.owner),
  'mehmet': ('Mehmet', 'Baba', Role.admin),
  'zeynep': ('Zeynep', null, Role.child),
  'can': ('Can', null, Role.child),
  'nermin': ('Nermin', 'Anneanne', Role.elder),
  'kemal': ('Kemal', 'Dede', Role.elder),
  'elif': ('Elif', 'Bakıcı', Role.caregiver),
};

const _places = {
  'home': ('Ev', 'home', GeoPoint(40.9836, 29.0268), 150.0),
  'office': ('Ofis', 'work', GeoPoint(41.0777, 29.0128), 200.0),
  'school': ('Okul', 'school', GeoPoint(41.0025, 29.0447), 200.0),
  'primary': ('İlkokul', 'school', GeoPoint(40.9712, 29.0561), 200.0),
  'grandparents': ('Üsküdar', 'other', GeoPoint(41.0245, 29.0153), 150.0),
};

String _phone(String id) =>
    '+90 555 000 00 0${_people.keys.toList().indexOf(id) + 1}';

Json _presence(String id) => switch (id) {
  'ayse' => presenceJson(
    'ok',
    battery: 82,
    place: 'office',
    since: const Duration(minutes: 49),
  ),
  'zeynep' => presenceJson(
    'ok',
    seen: const Duration(minutes: 4),
    battery: 47,
    ringer: 'silent',
    place: 'school',
    since: const Duration(hours: 1, minutes: 17),
  ),
  'can' => presenceJson(
    'low_battery',
    seen: const Duration(minutes: 9),
    battery: 12,
    place: 'primary',
    since: const Duration(hours: 1, minutes: 5),
  ),
  'nermin' => presenceJson(
    'ok',
    seen: const Duration(minutes: 11),
    battery: 91,
    charging: true,
    place: 'grandparents',
    since: const Duration(hours: 15, minutes: 20),
  ),
  'kemal' => presenceJson(
    'unreachable',
    seen: const Duration(hours: 2, minutes: 50),
    battery: 23,
  ),
  _ => presenceJson('ok'),
};

/// The answer to `GET /me/devices`.
Json devicesJson() => listToJson([
  {
    'id': 'device-1',
    'kind': 'phone',
    'platform': 'android',
    'model': 'Pixel 9',
    'appVersion': '1.0.0',
    'signedInAt': '2026-03-01T09:00:00.000Z',
    'lastSeenAt': ago(const Duration(minutes: 1)),
    'current': true,
    'main': true,
  },
]);
