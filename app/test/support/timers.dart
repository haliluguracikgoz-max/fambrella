import 'dart:async';
import 'dart:convert';

import 'app.dart';

/// Where somebody without a family stands.
const withoutFamily = '${Links.start}/family';

extension WithoutFamily on TestApp {
  /// The family is over for the person who uses this phone.
  void isOut() {
    server
      ..forget(familyPath)
      ..answer('GET /me', {
        'user': userJson(),
        'memberships': <Json>[],
        'licence': licenceJson(),
      });
    unawaited(settings.set('user.memberships', jsonEncode(listToJson([]))));
  }
}

/// A timer as the server sends it: Ayşe walks home and started it [started] ago for
/// [minutes]. [alerted] and [finished] are also "ago". The state that belongs to the time
/// unless given.
Json timerJson({
  String id = 'timer',
  String of = 'ayse',
  String? note = 'Eve yürüyorum',
  List<String> tells = const ['mehmet', 'nermin'],
  Duration started = const Duration(minutes: 6),
  int minutes = 30,
  String? status,
  Duration? alerted,
  List<Json> told = const [],
  Duration? finished,
}) {
  final left = Duration(minutes: minutes) - started;
  return {
    'id': id,
    'memberId': of,
    'note': note,
    'alertIds': tells,
    'startedAt': ago(started),
    'endsAt': ago(-left),
    'graceSec': 120,
    'status':
        status ??
        (alerted != null
            ? 'alerted'
            : (left > Duration.zero ? 'running' : 'due')),
    'alertedAt': alerted == null ? null : ago(alerted),
    'told': told,
    'finishedAt': finished == null ? null : ago(finished),
  };
}

/// The same by person, as `GET /me/timers/:id` sends it to [me]: it says itself who the
/// people are. Those in [first] hear of it before all others.
Json personalTimerJson(
  Json timer, {
  required String me,
  List<String> people = const ['mehmet', 'nermin'],
  List<String>? first,
  Json? point,
  String? place,
}) {
  final members = {
    for (final one in familyJson().list('members', (one) => one))
      one.str('id'): one,
  };
  Json person(String id) => {
    'name': members[id]!['displayName'],
    'colorIndex': members[id]!['colorIndex'],
  };
  final of = timer.str('memberId');
  return {
    ...timer,
    'me': me,
    'person': {...person(of), 'photoUrl': null, 'phone': members[of]!['phone']},
    'people': [
      for (final id in people)
        {
          'memberId': id,
          ...person(id),
          'first': (first ?? timer.strings('alertIds')).contains(id),
        },
    ],
    'point': point,
    'place': place,
  };
}

extension FakeTimers on FakeServer {
  /// The same in all families of the person, and in one they are out of.
  void personalTimers(List<Json> timers) {
    answer(
      'GET /me/timers',
      listToJson([
        for (final one in timers)
          if (one['finishedAt'] == null) one,
      ]),
    );
    for (final one in timers) {
      answer('GET /me/timers/${one['id']}', one);
    }
  }

  /// What is not over: in the list and one by one. The others only one by one.
  void timers(List<Json> timers) {
    answer(
      'GET $familyPath/timers',
      listToJson([
        for (final one in timers)
          if (one['finishedAt'] == null) one,
      ]),
    );
    for (final one in timers) {
      answer('GET $familyPath/timers/${one['id']}', one);
    }
  }
}
