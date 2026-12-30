import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

/// Why somebody is asked. [inactivity] and [tripLate] come from the server by itself.
enum CheckinKind { ask, inactivity, tripLate }

enum CheckinState { open, ok, help, cancelled, expired }

/// What ended a question.
enum CheckinEnd {
  answer,

  /// They used their phone.
  activity,

  /// They got to where they were going.
  arrival,

  /// An SOS has taken over.
  sos,

  /// Whoever asked took it back.
  withdrawn,

  /// Somebody has talked to them another way.
  settled,
}

/// The four steps of a question, as `docs/FEATURES.md` 6 counts them.
enum CheckinStep { ask, louder, close, family }

/// Somebody who heard that nobody answered, or that help is needed.
@immutable
class CheckinTold {
  const CheckinTold({required this.memberId, required this.at, this.reachedAt});

  factory CheckinTold.fromJson(Json json) => CheckinTold(
    memberId: json.str('memberId'),
    at: json.time('at'),
    reachedAt: json.timeOrNull('reachedAt'),
  );

  final String memberId;
  final DateTime at;

  /// When their phone showed it or rang. Null as long as it has not.
  final DateTime? reachedAt;
}

/// One question to one person, as this member may see it: `docs/api/features.md`
/// "Check-ins".
@immutable
class Checkin {
  const Checkin({
    required this.id,
    required this.kind,
    required this.fromIds,
    required this.toId,
    required this.askedAt,
    required this.reachable,
    required this.step,
    required this.loud,
    required this.steps,
    required this.firstIds,
    required this.told,
    required this.state,
    this.note,
    this.noteFromId,
    this.quietSince,
    this.shownAt,
    this.nextStepAt,
    this.endedBy,
    this.endedAt,
    this.answerNote,
    this.closedBy,
  });

  factory Checkin.fromJson(Json json) => Checkin(
    id: json.str('id'),
    kind: json.choice('kind', CheckinKind.values, or: CheckinKind.ask),
    fromIds: json.strings('fromIds'),
    toId: json.str('toId'),
    note: json.strOrNull('note'),
    noteFromId: json.strOrNull('noteFromId'),
    askedAt: json.time('askedAt'),
    quietSince: json.timeOrNull('quietSince'),
    shownAt: json.timeOrNull('shownAt'),
    reachable: json.flag('reachable'),
    step: CheckinStep.values[json.integer('step') - 1],
    loud: json.flag('loud'),
    steps: json.strings('steps').map(DateTime.parse).toList(),
    nextStepAt: json.timeOrNull('nextStepAt'),
    firstIds: json.strings('firstIds'),
    told: json.list('told', CheckinTold.fromJson),
    state: json.choice(
      'state',
      CheckinState.values,
      or: CheckinState.cancelled,
    ),
    endedBy: json.strOrNull('endedBy') == null
        ? null
        : json.choice('endedBy', CheckinEnd.values, or: CheckinEnd.answer),
    endedAt: json.timeOrNull('endedAt'),
    answerNote: json.strOrNull('answerNote'),
    closedBy: json.strOrNull('closedBy'),
  );

  final String id;
  final CheckinKind kind;

  /// Who asks, in the order they did. Empty when nobody but the server asks.
  final List<String> fromIds;
  final String toId;

  /// The latest words of [noteFromId], one of those who ask.
  final String? note;
  final String? noteFromId;
  final DateTime askedAt;

  /// The last sign of life before an [CheckinKind.inactivity] question.
  final DateTime? quietSince;

  /// When it first appeared on their phone.
  final DateTime? shownAt;

  /// Their phone can be reached right now.
  final bool reachable;

  /// The last step that was taken.
  final CheckinStep step;

  /// Whether the second step rings like an alarm. Otherwise it is asked once more.
  final bool loud;

  /// When each step was taken, or will be if there is no answer.
  final List<DateTime> steps;
  final DateTime? nextStepAt;

  /// Whom [CheckinStep.close] tells.
  final List<String> firstIds;

  /// In the order they were told.
  final List<CheckinTold> told;
  final CheckinState state;
  final CheckinEnd? endedBy;
  final DateTime? endedAt;

  /// The words of the person who was asked.
  final String? answerNote;

  /// Who closed it although there was no answer.
  final String? closedBy;

  /// Nobody has answered, and somebody still waits.
  bool get isOpen => state == CheckinState.open && !isExpired;

  /// After twelve hours the server has closed it, also if this phone could not hear of it.
  bool get isExpired =>
      state == CheckinState.expired ||
      (state == CheckinState.open &&
          clock.now().difference(askedAt) >= const Duration(hours: 12));

  /// They pressed "Yardım lazım", and no SOS has taken over.
  bool get isCallForHelp =>
      state == CheckinState.help && endedBy == CheckinEnd.answer;

  DateTime timeOf(CheckinStep step) => steps[step.index];

  bool hasTaken(CheckinStep other) => step.index >= other.index;

  /// Who heard in this step that there is no answer.
  List<CheckinTold> toldIn(CheckinStep other) {
    if (isCallForHelp || !hasTaken(other)) return const [];
    bool isLater(CheckinTold one) =>
        hasTaken(CheckinStep.family) &&
        !one.at.isBefore(timeOf(CheckinStep.family));
    return [
      for (final one in told)
        if (isLater(one) == (other == CheckinStep.family)) one,
    ];
  }

  /// Who heard "Yardım lazım". From then on [told] holds only them.
  List<CheckinTold> get helpers => isCallForHelp ? told : const [];

  /// As the server will see it when this "İyiyim" has arrived there. It also takes back
  /// "Yardım lazım", and a few words may follow it.
  Checkin withOk({required DateTime at, String? note}) {
    final isAnswered = state == CheckinState.ok;
    final addsWords = endedBy == CheckinEnd.answer && note != null;
    if (endedBy == CheckinEnd.sos || (isAnswered && !addsWords)) return this;
    return _answered(CheckinState.ok, at: at, words: note, told: told);
  }

  /// The same for "Yardım lazım", until the server says who has heard it.
  Checkin withHelp({required DateTime at}) =>
      _answered(CheckinState.help, at: at, told: const []);

  Checkin _answered(
    CheckinState state, {
    required DateTime at,
    required List<CheckinTold> told,
    String? words,
  }) => Checkin(
    id: id,
    kind: kind,
    fromIds: fromIds,
    toId: toId,
    note: note,
    noteFromId: noteFromId,
    askedAt: askedAt,
    quietSince: quietSince,
    shownAt: shownAt,
    reachable: reachable,
    step: step,
    loud: loud,
    steps: steps,
    firstIds: firstIds,
    told: told,
    state: state,
    endedBy: CheckinEnd.answer,
    endedAt: at.isBefore(askedAt) ? askedAt : at,
    answerNote: words,
  );
}

extension Checkins on List<Checkin> {
  /// The question that waits for an answer of this person.
  Checkin? openTo(String memberId) =>
      firstWhereOrNull((one) => one.isOpen && one.toId == memberId);
}
