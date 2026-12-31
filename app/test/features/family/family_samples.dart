import 'dart:async';

import 'package:flutter/services.dart';

import '../../support/app.dart';

/// An invitation as the server keeps it. [member] is the place that is kept for somebody
/// with a name: `invited-selin`.
Json inviteJson({
  String id = 'invite-1',
  String code = 'K7M4PX',
  String? member,
  Duration left = const Duration(hours: 48),
}) => {
  'id': id,
  'code': code,
  'url': 'https://www.fambrella.online/i/$code',
  'role': 'adult',
  'memberId': member,
  'email': null,
  'expiresAt': timeToJson(shotTime.add(left)),
  'usedAt': null,
  'createdBy': 'ayse',
};

/// Somebody whose app has been closed for two days.
Json appOffJson({String state = 'paused'}) => {
  'presence': {
    'state': state,
    'off': true,
    'lastSeenAt': ago(const Duration(days: 2)),
    'battery': null,
    'ringer': null,
    'place': null,
  },
};

/// [chosen] hear first about Nermin, and Fambrella is off on the phones of [off].
void closeContactsOff(TestApp app, List<String> chosen, List<String> off) =>
    app.server.answer(
      'GET $familyPath',
      familyJson(
        change: {
          for (final id in off) id: appOffJson(),
          'nermin': {'closeContactIds': chosen},
        },
      ),
    );

/// Neither the trial nor the subscription of [me] lasts any longer.
void closeApp(TestApp app, {String me = 'ayse'}) {
  final ended = licenceJson(
    state: 'ended',
    until: timeToJson(shotTime.subtract(const Duration(days: 1))),
  );
  app.server
    ..answer('GET /me', {
      'silentSosFrom': null,
      'user': userJson(id: me),
      'memberships': [membershipJson(me: me)],
      'licence': ended,
    })
    ..answer('GET /me/licence', ended);
}

/// The way from the settings, the only one while the app is closed.
Future<void> goToFamily(WidgetTester tester, TestApp app) async {
  unawaited(app.router.push(Links.family));
  await tester.settle();
}

/// Android's share sheet opens and closes again. Returns what was handed to it.
List<String> sharesInto(WidgetTester tester) {
  final said = <String>[];
  tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
    const MethodChannel('dev.fluttercommunity.plus/share'),
    (call) async {
      said.add((call.arguments as Map)['text'] as String);
      return 'success';
    },
  );
  return said;
}

const invitesPath = '$familyPath/invites';

/// The member that [invitedJson] makes for Selin.
const selin = 'invited-selin';

/// The family with a place for Selin, whose invitation is valid for [left].
void inviteSelin(
  TestApp app, {
  Duration left = const Duration(hours: 31),
  Role role = Role.adult,
  String me = 'ayse',
  Iterable<String> who = everybody,
}) => app.server
  ..answer(
    'GET $familyPath',
    familyJson(
      me: me,
      who: who,
      invited: [invitedJson('Selin', role: role)],
    ),
  )
  ..answer(
    'GET $invitesPath',
    listToJson([inviteJson(member: selin, left: left)]),
  );

/// The other phone has read the code: Selin is here.
void selinJoins(
  TestApp app, {
  String name = 'Selin',
  Iterable<String> who = everybody,
}) {
  final json = familyJson(
    who: who,
    invited: [
      {...invitedJson('Selin'), 'displayName': name},
    ],
  );
  (json['members']! as List<Json>).last['status'] = 'active';
  app.server
    ..answer('GET $familyPath', json)
    ..answer('GET $invitesPath', listToJson(const []))
    ..emit('member.changed', {'memberId': selin});
}

Json contactJson(String id, String name, {String? relation, int end = 8}) => {
  'id': id,
  'name': name,
  'phone': '+90555000000$end',
  'relation': relation,
};

String contactsOf(String memberId) =>
    '$familyPath/members/$memberId/emergency-contacts';

final neighbours = [
  contactJson('nurten', 'Nurten', relation: 'Komşu'),
  contactJson('tarik', 'Tarık', relation: 'Aile hekimi', end: 9),
  contactJson('selma', 'Selma', end: 7),
];
