import 'dart:io';

import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/contract.dart';
import '../support/fake_server.dart';
import '../support/family.dart';

/// `FakeServer` holds every request and answer of all app tests against the real server.
/// Here it is seen to say no.
void main() {
  final contract = Contract.ours;
  const items = '$familyPath/lists/shopping/items';

  List<String> sent(Json body, {String path = items}) =>
      contract.request('POST', path, const {}, body);

  test('knows the calls of the server and no others', () {
    expect(contract.request('GET', familyPath, const {}, null), isEmpty);
    expect(contract.request('GET', '/media/photo', const {}, null), isEmpty);
    for (final (method, path) in [
      ('GET', '/family/yilmaz'),
      ('PUT', items),
      // Without its `/v1` a call never reaches a route.
      ('GET', 'not below /v1: /media/photo'),
      // Only there to try things out.
      ('POST', '/dev/clock'),
    ]) {
      expect(contract.request(method, path, const {}, null), [
        'the server has no such call',
      ], reason: '$method $path');
    }
  });

  test('finds what the server would refuse', () {
    expect(sent({'text': 'Süt', 'dueAt': '2026-12-31'}), isEmpty);
    expect(sent({'text': 'Süt', 'dueAt': null}), isEmpty);
    expect(sent({}), ['body.text: missing']);
    expect(sent({'text': 7}), ['body.text: 7 is no string']);
    expect(sent({'text': ''}), ['body.text: "" is too short']);
    expect(sent({'text': 'Süt', 'colour': 'red'}), ['body.colour: unknown']);
    expect(sent({'text': 'Süt', 'dueAt': 'tomorrow'}), hasLength(1));
    expect(
      sent({'text': 'Süt', 'at': '2026-12-30T09:41:00'}),
      ['body.at: "2026-12-30T09:41:00" is no date-time'],
      reason: 'Nobody knows in which zone',
    );
    expect(contract.request('POST', items, const {}, null), hasLength(1));
    expect(contract.request('GET', familyPath, const {'who': 'can'}, null), [
      'query: the server looks at none',
    ]);
    expect(
      contract.request('GET', '$familyPath/feed', const {'limit': '20'}, null),
      isEmpty,
    );
    expect(
      contract.request('GET', '$familyPath/feed', const {'limit': 'x'}, null),
      hasLength(1),
    );
  });

  test('finds what the server would never answer', () {
    expect(contract.answer('GET', familyPath, familyJson()), isEmpty);
    final broken = familyJson()..remove('me');
    expect(contract.answer('GET', familyPath, broken), ['answer.me: missing']);
    expect(
      contract.answer('GET', '$familyPath/lists', const <Json>[]),
      hasLength(1),
      reason: 'Lists come as {items: []}',
    );
    expect(contract.answer('GET', familyPath, null), hasLength(1));
    expect(contract.answer('POST', '/auth/logout', null), isEmpty);
    expect(contract.error(409, 'conflict'), isEmpty);
    expect(contract.error(500, 'conflict'), hasLength(1));
    expect(contract.error(400, 'invalid'), hasLength(1));
  });

  test('knows what the live connection and the feed say', () {
    expect(
      contract.event('med.changed', {'id': 'a', 'memberId': 'can'}),
      isEmpty,
    );
    expect(contract.event('med.changed', {'id': 'a'}), hasLength(1));
    expect(
      contract.event('meds.changed', const <String, dynamic>{}),
      hasLength(1),
    );
    expect(contract.frame({'type': 'ping'}), isEmpty);
    expect(contract.frame({'type': 'hello'}), isNotEmpty);
    Json feed(Json data) => {
      'items': [
        {
          'id': 'entry',
          'at': '2026-12-30T09:41:00.000Z',
          'type': 'mood.set',
          'actorId': 'can',
          'subjectId': null,
          'data': data,
        },
      ],
      'people': <Object>[],
      'nextBefore': null,
    };
    List<String> told(Json data) =>
        contract.answer('GET', '$familyPath/feed', feed(data));
    expect(told({'day': '2026-12-30', 'level': 4, 'note': null}), isEmpty);
    expect(told({'day': '2026-12-30', 'level': '4', 'note': null}), [
      'mood.set.level: "4" is no number',
    ]);
    expect(told({'day': '2026-12-30', 'mood': 4, 'note': null}), hasLength(2));
  });

  test('every event the app waits for is one the server sends', () {
    final waits = <String>{
      for (final file in Directory('lib').listSync(recursive: true))
        if (file is File && file.path.endsWith('.dart'))
          for (final match in RegExp(
            r"refreshOn: (?:const )?\{([^}]*)\}|event\.type [!=]= ('[\w.]+')",
          ).allMatches(file.readAsStringSync()))
            for (final name in RegExp(
              r"'([\w.]+)'",
            ).allMatches(match[1] ?? match[2]!))
              name[1]!,
    };
    expect(waits, contains('family.changed'));
    expect(waits.difference(contract.events), isEmpty);
  });

  test('a test with an answer the server never gives goes red', () {
    final server = FakeServer()
      ..open(Uri())
      ..emit('plan.changed');
    expect(server.problems, ['event: plan.changed: the server has none']);
    // Otherwise this very test would.
    server.problems.clear();
  });

  test('every error of the server has a name here', () {
    expect({
      for (final code in ApiErrorCode.values)
        if (code.wire case final wire?) wire,
    }, Contract.ours.errors.toSet());
  });
}
