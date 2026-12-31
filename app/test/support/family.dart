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

/// Six more, for the pictures of a large family: long names, and people who live
/// together. `familyJson(who: largeFamily)`, `locationsJson(who: largeFamily)`.
const largeFamily = [
  ...everybody,
  'selin',
  'burak',
  'elif',
  'hasan',
  'max',
  'uroma',
];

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

/// Ayşe before she has said yes to anything.
Json withoutConsents() => {
  ...userJson(),
  'consents': {'terms': null, 'health': null},
};

/// A part of a long list. [before] leads to the next one.
Json pageJson(List<Json> items, {String? before}) => {
  ...listToJson(items),
  'nextBefore': before,
};

/// The answer to `GET /me` and to everything that changes it.
Json meJson({
  String me = 'ayse',
  Json? user,
  List<Json>? memberships,
  Json? licence,
  String? silentSosFrom,
}) => {
  'user': user ?? userJson(id: me),
  'memberships': memberships ?? [membershipJson(me: me)],
  'licence': licence ?? licenceJson(),
  'silentSosFrom': silentSosFrom,
};

/// What `GET /me` says about the licence: in every picture and most tests the first
/// seven days, which end on Tuesday, 5 January.
Json licenceJson({
  String state = 'trial',
  String? until = '2027-01-05T12:00:00.000Z',
  bool renews = false,
  String? store,
  String? kind,
  bool alarms = true,
  bool alarmsWhenOff = true,
}) => {
  'licenceId': licenceId,
  'state': state,
  'until': until,
  'renews': renews,
  'store': store,
  'kind': kind,
  'alarms': alarms,
  'alarmsWhenOff': alarmsWhenOff,
};

/// Paid until the end of next year.
Json paidLicenceJson({bool renews = true}) => licenceJson(
  state: 'active',
  until: '2027-12-30T12:00:00.000Z',
  renews: renews,
  store: 'play',
  kind: 'subscription',
);

/// Paid once, on top of the free days.
Json paidYearJson({String until = '2028-01-05T12:00:00.000Z'}) =>
    licenceJson(state: 'active', until: until, store: 'play', kind: 'year');

const licenceId = '7b0f3f6e-8d0e-4c55-9d39-2f6f0a9c1e11';

Json membershipJson({String me = 'ayse'}) => {
  'family': {'id': familyId, 'name': familyName},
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
  'family': {'id': familyId, 'name': familyName},
  'me': me,
  'members': [
    for (final id in who)
      {
        ...memberJson(id),
        // The two lists are the same, except while a close contact's app is off.
        'alarmContactIds': ?change[id]?['closeContactIds'],
        ...?change[id],
      },
    ...invited,
  ],
};

Json memberJson(String id) {
  final (name, relation, role) = _people[id]!;
  final close = id == 'ayse' ? ['mehmet'] : ['ayse'];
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
    'closeContactIds': close,
    'alarmContactIds': close,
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
/// `off`, `sos`. [place] is one of the ids of [placesJson]. With [off] Fambrella is off on
/// this phone; then the state is `paused`.
Json presenceJson(
  String state, {
  Duration seen = const Duration(minutes: 1),
  int battery = 64,
  bool charging = false,
  String ringer = 'normal',
  String? place,
  Duration since = const Duration(hours: 1),
  bool off = false,
}) => {
  'state': state,
  'off': off,
  'lastSeenAt': ago(seen),
  'battery': off ? null : {'pct': battery, 'charging': charging},
  'ringer': off ? null : ringer,
  'place': place == null
      ? null
      : {
          'id': place,
          'name': _places[place]!.$1,
          'kind': _places[place]!.$2,
          'since': ago(since),
        },
};

/// The family where Fambrella is off on the phones of [who].
Json familyWithAppOff(Iterable<String> who, {String me = 'ayse'}) => familyJson(
  me: me,
  change: {
    for (final id in who)
      id: {
        'presence': presenceJson(
          'paused',
          seen: const Duration(days: 2),
          off: true,
        ),
      },
  },
);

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
  Iterable<String> who = everybody,
  Map<String, String> hidden = const {},
  Map<String, double> approximate = const {},
}) => {
  'items': [
    for (final id in who)
      if (positions[id] case final at? when !hidden.containsKey(id))
        {
          'memberId': id,
          'point': pointJson(
            at,
            when: _presence(id)['lastSeenAt'] as String?,
            motion: id == 'mehmet' ? 'vehicle' : 'still',
            source: id == 'mehmet' ? 'moving' : 'still',
          ),
          'approximate': approximate.containsKey(id),
          'radiusM': approximate[id],
        },
  ],
  'hidden': [
    for (final MapEntry(key: id, value: reason) in hidden.entries)
      {'memberId': id, 'reason': reason},
  ],
};

/// A position as a phone has measured it, by default just now.
Json pointJson(
  GeoPoint at, {
  String? when,
  double accuracy = 14,
  String motion = 'still',
  String source = 'live',
}) => {
  'at': when ?? ago(Duration.zero),
  'lat': at.lat,
  'lng': at.lng,
  'accuracy': accuracy,
  'speed': null,
  'heading': null,
  'altitude': null,
  'motion': motion,
  'source': source,
  'mock': false,
};

/// What the live connection says when somebody has moved.
Json movedJson(
  String memberId,
  GeoPoint at, {
  String? when,
  String motion = 'vehicle',
  String source = 'live',
}) => {
  'memberId': memberId,
  'point': pointJson(at, when: when, motion: motion, source: source),
  'approximate': false,
  'radiusM': null,
};

/// The answer to `GET /families/yilmaz/shares`, seen from [me]: everybody sees everybody.
/// [mine] is how I share with somebody instead, [theirs] is the other direction:
/// `sharesJson(mine: {'nermin': shareJson('off')}, theirs: {'kemal': 'off'})`.
/// With [answers] only those are chosen and everything else is off, as it is after
/// joining.
Json sharesJson({
  String me = 'ayse',
  Iterable<String> who = everybody,
  Map<String, Json> mine = const {},
  Map<String, String> theirs = const {},
  Map<String, String>? answers,
}) => sharesOf([
  for (final id in who)
    if (id != me)
      shareWithJson(
        id,
        mine:
            mine[id] ??
            shareJson(
              answers == null ? 'precise' : answers[id] ?? 'off',
              chosen: answers?.containsKey(id) ?? true,
            ),
        theirs: theirs[id] ?? 'precise',
      ),
]);

/// The same from single entries.
Json sharesOf(List<Json> items) => {
  ...listToJson(items),
  'myCircle': {'lat': 41.0725, 'lng': 29.0195, 'radiusM': 1500},
};

/// What the member [id] and I let each other see.
Json shareWithJson(String id, {Json? mine, String theirs = 'precise'}) {
  final share = mine ?? shareJson('precise');
  final now = (share['temp'] as Json?)?['mode'] ?? share['mode'];
  return {
    'memberId': id,
    'mine': share,
    'theirs': {'mode': theirs},
    'visible': now != 'off' && theirs != 'off',
  };
}

/// How somebody shares: [mode] for good, and [temp] instead of it until [until].
/// Whoever has only joined so far has not [chosen] anything.
Json shareJson(
  String mode, {
  String? temp,
  String? until,
  bool chosen = true,
}) => {
  'mode': mode,
  'chosen': chosen,
  'temp': temp == null ? null : {'mode': temp, 'until': until},
};

/// Where they are, all in Istanbul.
const positions = {
  'ayse': GeoPoint(41.0777, 29.0128),
  'mehmet': GeoPoint(41.0462, 29.0304),
  'zeynep': GeoPoint(41.0025, 29.0447),
  'can': GeoPoint(40.9712, 29.0561),
  'nermin': GeoPoint(41.0245, 29.0153),
  'kemal': GeoPoint(41.0428, 28.9874),
  'selin': GeoPoint(40.9902, 29.0977),
  'burak': GeoPoint(40.9902, 29.0977),
  'elif': GeoPoint(41.0246, 29.0154),
  'hasan': GeoPoint(41.0112, 28.9512),
  'max': GeoPoint(40.9716, 29.0566),
  'uroma': GeoPoint(41.0245, 29.0152),
};

const _people = {
  'ayse': ('Ayşe', 'Anne', Role.owner),
  'mehmet': ('Mehmet', 'Baba', Role.admin),
  'zeynep': ('Zeynep', null, Role.child),
  'can': ('Can', null, Role.child),
  'nermin': ('Nermin', 'Anneanne', Role.elder),
  'kemal': ('Kemal', 'Dede', Role.elder),
  'elif': ('Elif', 'Bakıcı', Role.caregiver),
  'selin': ('Selin', 'Teyze', Role.adult),
  'burak': ('Burak', 'Enişte', Role.adult),
  'hasan': ('Hasan', 'Büyük amca', Role.elder),
  'max': ('Maximilian-Alexander', 'Kuzen', Role.child),
  'uroma': ('Büyükanneannem Nermin', null, Role.elder),
};

const _places = {
  'home': ('Ev', 'home', GeoPoint(40.9836, 29.0268), 150.0),
  'office': ('Ofis', 'work', GeoPoint(41.0777, 29.0128), 200.0),
  'school': ('Okul', 'school', GeoPoint(41.0025, 29.0447), 200.0),
  'primary': ('İlkokul', 'school', GeoPoint(40.9712, 29.0561), 200.0),
  'grandparents': ('Üsküdar', 'other', GeoPoint(41.0245, 29.0153), 150.0),
};

String _phone(String id) {
  final last = _people.keys.toList().indexOf(id) + 1;
  return '+90 555 000 00 ${'$last'.padLeft(2, '0')}';
}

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
