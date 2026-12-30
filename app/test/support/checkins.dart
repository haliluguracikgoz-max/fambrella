import 'package:fambrella/modules/modules.dart';

import 'fake_server.dart';
import 'family.dart';

/// A question as the server sends it: Ayşe has asked Kemal, [asked] ago, and nobody has
/// answered. The steps follow after 5, 10 and 20 minutes, and [step] is the one that
/// belongs to the time unless given. [shown], [quiet] and [ended] are also "ago".
///
/// ```dart
/// app.server.checkins([checkinJson(from: ['mehmet'], to: 'ayse')]);
/// ```
Json checkinJson({
  String id = 'question',
  String kind = 'ask',
  List<String> from = const ['ayse'],
  String to = 'kemal',
  Duration asked = const Duration(minutes: 3),
  String? note,
  String? noteFrom,
  Duration? quiet,
  Duration? shown,
  bool reachable = true,
  int? step,
  bool loud = true,
  List<String> first = const ['ayse'],
  List<Json> told = const [],
  String state = 'open',
  String? endedBy,
  Duration? ended,
  String? answer,
  String? closedBy,
}) {
  final minutes = asked.inMinutes;
  final last =
      step ?? (minutes < 5 ? 1 : (minutes < 10 ? 2 : (minutes < 20 ? 3 : 4)));
  final isOpen = state == 'open';
  String at(int minute) => ago(asked - Duration(minutes: minute));
  return {
    'id': id,
    'kind': kind,
    'fromIds': from,
    'toId': to,
    'note': note,
    'noteFromId': note == null ? null : (noteFrom ?? from.first),
    'askedAt': at(0),
    'quietSince': quiet == null ? null : ago(quiet),
    'shownAt': shown == null ? null : ago(shown),
    'reachable': reachable,
    'step': last,
    'loud': loud,
    'steps': [at(0), at(5), at(10), at(20)],
    'nextStepAt': isOpen && last < 4 ? at(const [5, 10, 20][last - 1]) : null,
    'firstIds': first,
    'told': told,
    'state': state,
    'endedBy': endedBy,
    'endedAt': ended == null ? null : ago(ended),
    'answeredAt': endedBy == 'answer' && ended != null ? ago(ended) : null,
    'answerNote': answer,
    'closedBy': closedBy,
  };
}

/// Somebody who was told about a question, [at] ago. [reached] ago their phone showed it.
Json toldJson(String memberId, Duration at, {Duration? reached}) => {
  'memberId': memberId,
  'at': ago(at),
  'reachedAt': reached == null ? null : ago(reached),
};

extension FakeCheckins on FakeServer {
  /// What I asked, was asked or was told about: in the list and one by one.
  void checkins(List<Json> questions) {
    answer('GET $familyPath/checkins', listToJson(questions));
    for (final question in questions) {
      answer('GET $familyPath/checkins/${question['id']}', question);
    }
  }
}
