import 'package:fambrella/features/simple/data/big_calls.dart';
import 'package:fambrella/features/simple/data/big_sounds.dart';

import '../../support/app.dart';
import '../health/health_samples.dart';

const sayOk = 'POST $familyPath/ok';
const changeNermin = 'PATCH $familyPath/members/nermin';

/// What Nermin's phone has done outside the app.
class BigPhone {
  final sounds = <BigSound>[];
  final dialled = <String>[];
}

/// Nermin uses the big buttons and knows them already. A device that [cannotCall] is a
/// tablet.
BigPhone bigButtons(
  TestApp app, {
  Iterable<String> who = everybody,
  Map<String, Json> change = const {},
  List<Json> more = const [],
  bool isNew = false,
  bool cannotCall = false,
}) {
  final phone = BigPhone();
  app.settings.set('user.simple', 'on');
  if (!isNew) app.settings.set('user.simple.intro', 'done');
  useBigButtons(app, isOn: true, who: who, change: change, more: more);
  app.server.answer(sayOk, const <String, Object?>{});
  // The next answer about the family says the same as this one.
  app.server.on(changeNermin, (request) {
    final isOn = (request.body! as Json)['simpleMode'] as bool;
    useBigButtons(app, isOn: isOn, who: who, change: change, more: more);
    return memberJson('nermin');
  });
  app.replace.addAll([
    bigSoundProvider.overrideWithValue((sound) async {
      phone.sounds.add(sound);
    }),
    dialProvider.overrideWithValue((number) async {
      phone.dialled.add(number);
      return !cannotCall;
    }),
  ]);
  return phone;
}

/// What the server says about the family from now on.
void useBigButtons(
  TestApp app, {
  required bool isOn,
  Iterable<String> who = everybody,
  Map<String, Json> change = const {},
  List<Json> more = const [],
}) => app.server.answer(
  'GET $familyPath',
  familyJson(
    me: 'nermin',
    who: who,
    change: {
      ...change,
      'nermin': {...?change['nermin'], 'simpleMode': isOn},
    },
    invited: more,
  ),
);

/// Nobody but Nermin has Fambrella on.
final allOff = {
  for (final id in everybody)
    if (id != 'nermin') id: {'presence': presenceJson('paused', off: true)},
};

/// Six more, some with long names, and all with a phone.
List<Json> sixMore() => [
  for (final (i, name) in const [
    'Büyükanneannem Nermin',
    'Abdurrahman Karamanoğlu',
    'Selin',
    'Emre',
    'Defne',
    'Ömer',
  ].indexed)
    {
      ...memberJson('elif'),
      'id': 'more-$i',
      'displayName': name,
      'colorIndex': i,
      'presence': null,
    },
];

/// What Ayşe has entered for Nermin.
Json nerminsCard() => {
  ...emptyCardJson(contacts: [contactJson('Ayşe', '+905550000001')]),
  'bloodType': '0+',
  'allergies': ['Penisilin', 'Fındık'],
  'conditions': ['Yüksek tansiyon'],
  'notes': 'Sol kulağım az duyar',
  'birthDate': '1948-04-03',
  'medicines': [
    {'name': 'Tansiyon ilacı', 'dose': '1 tablet'},
    {'name': 'Kalsiyum', 'dose': '1 tablet'},
  ],
};
