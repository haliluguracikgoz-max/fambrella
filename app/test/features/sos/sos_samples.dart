import 'dart:async';
import 'dart:convert';

import '../../support/app.dart';

/// Where Zeynep is, 860 m from home, as one reads it to the emergency services.
const danger = GeoPoint(40.9789, 29.035);

Json endedLicenceJson({bool alarms = true}) => licenceJson(
  state: 'ended',
  until: ago(const Duration(days: 1)),
  alarms: alarms,
);

/// The emergency of [who], as `GET /me/sos/:id` tells it. [knows] says how far it has got
/// with each person: `sms`, `reached`, `seen` or `coming`, which they said [comingAgo].
Json sosJson({
  String id = 'sos-zeynep',
  String who = 'zeynep',
  String kind = 'sos',
  Duration since = const Duration(seconds: 70),
  GeoPoint? at = danger,
  Duration seenAt = const Duration(seconds: 4),
  String? place,
  String? note,
  String? reason,
  String? endedBy,
  Map<String, String> knows = const {
    'ayse': 'reached',
    'mehmet': 'reached',
    'nermin': 'reached',
  },
  Duration? comingAgo,
  bool hasWay = false,
}) {
  final person = memberJson(who);
  final point = at == null ? null : _pointJson(at, ago(seenAt));
  return {
    'id': id,
    'familyId': familyId,
    'memberId': who,
    'person': {
      'name': person['displayName'],
      'photoUrl': null,
      'colorIndex': person['colorIndex'],
      // Nobody may call during a silent one.
      'phone': kind == 'silent' ? null : person['phone'],
    },
    'kind': kind,
    'startedAt': ago(since),
    'endedAt': reason == null ? null : ago(Duration.zero),
    'endedBy': endedBy,
    'reason': reason,
    'point': point,
    'place': place,
    'note': note,
    'responses': [
      for (final MapEntry(key: memberId, value: state) in knows.entries)
        {
          'memberId': memberId,
          'name': memberJson(memberId)['displayName'],
          'reached': state != 'sms',
          'sms': state == 'sms',
          'seenAt': state == 'seen' || state == 'coming' ? ago(since) : null,
          'comingAt': state == 'coming' ? ago(comingAgo ?? since) : null,
        },
    ],
    'track': [
      if (hasWay)
        for (final (i, at) in _way.indexed)
          [
            shotTime
                    .subtract(since * (1 - i / _way.length))
                    .millisecondsSinceEpoch ~/
                1000,
            at.lat,
            at.lng,
            12,
          ],
    ],
  };
}

Json _pointJson(GeoPoint at, String when) =>
    pointJson(at, when: when, accuracy: 9, motion: 'walking', source: 'sos');

const _way = [
  GeoPoint(40.9836, 29.0268),
  GeoPoint(40.9829, 29.0289),
  GeoPoint(40.9811, 29.0312),
  GeoPoint(40.9798, 29.0338),
  danger,
];

/// The people this phone would write to: two of the family and a neighbour.
List<SosSms> texts(SosSmsState state, {SosSmsState? last}) => [
  SosSms(
    memberId: 'mehmet',
    name: 'Mehmet',
    phone: '+90 555 000 00 02',
    state: state,
  ),
  SosSms(
    memberId: 'nermin',
    name: 'Nermin',
    phone: '+90 555 000 00 05',
    state: state,
  ),
  SosSms(name: 'Selin', phone: '+90 555 000 00 09', state: last ?? state),
];

extension Emergencies on TestApp {
  /// The licence has ended, and this phone knows it. With [alarms] an emergency still
  /// works, as it is meant to.
  void losesLicence({bool alarms = true}) {
    final licence = endedLicenceJson(alarms: alarms);
    unawaited(settings.set('user.licence', jsonEncode(licence)));
    server
      ..answer('GET /me', {
        'silentSosFrom': null,
        'user': userJson(),
        'memberships': [membershipJson()],
        'licence': licence,
      })
      ..answer('GET /me/licence', licence);
  }

  /// Other people's emergencies.
  void knowsOf(List<Json> open) {
    server.answer('GET /me/sos', listToJson(open));
    for (final sos in open) {
      final id = sos.str('id');
      server
        ..answer('GET /me/sos/$id', sos)
        ..answer('POST $familyPath/sos/$id/respond', sos);
    }
  }

  /// The own one, [since] ago. [knows] as in [sosJson].
  void runsSos({
    SosKind kind = SosKind.sos,
    SosStage stage = SosStage.sent,
    Duration since = const Duration(seconds: 84),
    Map<String, String> knows = const {},
    List<SosSms> sms = const [],
    List<String> unreached = const [],
    List<String> near = const [],
  }) {
    List<String> those(Set<String> states) => [
      for (final MapEntry(key: id, value: state) in knows.entries)
        if (states.contains(state)) id,
    ];
    phone.alert.setSos(
      SosProgress(
        id: 'sos-1',
        kind: kind,
        stage: stage,
        startedAt: shotTime.subtract(since),
        reached: those({'reached', 'seen', 'coming'}),
        seen: those({'seen', 'coming'}),
        coming: those({'coming'}),
        near: near,
        unreached: [
          for (final id in unreached)
            SosUnreached(
              memberId: id,
              name: memberJson(id).str('displayName'),
              phone: memberJson(id).str('phone'),
            ),
        ],
        sms: sms,
      ),
    );
  }

  /// Somebody has signed in on this phone a short time ago, with a code from her mails.
  /// The server says who gets the silent SOS to none of them before the third of January.
  void isNewHere() {
    const from = '2027-01-03T09:00:00.000Z';
    FakeError refuse(FakeRequest _) => throw const FakeError(
      403,
      'forbidden',
      message: 'Bu telefona yeni giriş yapıldı.',
    );
    server
      ..answer('GET /me', meJson(silentSosFrom: from))
      ..on('GET $familyPath/members/ayse/silent-sos', refuse)
      ..on('PUT $familyPath/members/ayse/silent-sos', refuse);
  }

  /// Nobody else is in the family yet.
  void isAlone() =>
      server.answer('GET $familyPath', familyJson(who: const ['ayse']));

  /// What the server knows of the choice who gets the silent one.
  void choosesSilent({
    Object to = 'family',
    Object contacts = 'all',
    List<String> sameNumber = const [],
    List<String> gone = const [],
    String me = 'ayse',
  }) {
    final path = '$familyPath/members/$me/silent-sos';
    Json answer(Object to, Object contacts, List<String> gone) => {
      'to': to,
      'contacts': contacts,
      'sameNumber': sameNumber,
      'gone': [
        for (final name in gone) {'name': name},
      ],
    };
    server
      ..answer('GET $path', answer(to, contacts, gone))
      ..on('PUT $path', (request) {
        final body = request.body! as Json;
        return answer(body['to']! as Object, body['contacts']! as Object, []);
      })
      ..answer(
        'GET $familyPath/members/$me/emergency-contacts',
        listToJson([
          {
            'id': 'selin',
            'name': 'Selin',
            'phone': '+905550000009',
            'relation': 'Komşu',
          },
          {
            'id': 'second',
            'name': 'Mehmet iş',
            'phone': '+905550000002',
            'relation': null,
          },
        ]),
      );
  }
}
