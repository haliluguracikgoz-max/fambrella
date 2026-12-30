import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// One line of what has become of a question, or of what will.
@immutable
class QuestionStep {
  const QuestionStep({
    required this.at,
    required this.text,
    this.detail,
    this.people = const [],
    this.state = FbTimeState.past,
  });

  final DateTime at;
  final String text;

  /// Whose phone has not got it yet.
  final String? detail;
  final List<Member> people;
  final FbTimeState state;

  QuestionStep get lit => QuestionStep(
    at: at,
    text: text,
    detail: detail,
    people: people,
    state: FbTimeState.lit,
  );
}

/// What a question to somebody else says to whoever asked or was told: `docs/SCREENS.md`,
/// `safety/asked`. A step that will not come does not stand there, and nothing is claimed
/// that the server does not know.
class QuestionWords {
  QuestionWords(this.question, this.family, this.format);

  final Checkin question;
  final FamilyState family;
  final FbFormat format;

  L10n get _l10n => format.l10n;
  Member? get person => family.member(question.toId);
  late final String _name = _nameOf(question.toId);
  late final bool _iAsked = question.fromIds.contains(family.myId);

  /// What is true right now.
  String get title => switch (question) {
    Checkin(isOpen: true, reachable: false) => _l10n.checkinsOutOfReach(
      name: _name,
    ),
    Checkin(isOpen: true) => _l10n.checkinsNoAnswerYet(name: _name),
    Checkin(state: CheckinState.help) => _l10n.checkinsNeedsHelp(name: _name),
    Checkin(endedBy: CheckinEnd.activity) => _l10n.checkinsHasUsedPhone(
      name: _name,
    ),
    Checkin(endedBy: CheckinEnd.arrival) => _l10n.checkinsHasArrived(
      name: _name,
    ),
    Checkin(state: CheckinState.ok) => _l10n.checkinsIsOk(name: _name),
    Checkin(endedBy: CheckinEnd.settled, :final closedBy?) =>
      _l10n.checkinsTalked(
        who: closedBy == family.myId ? 'me' : 'other',
        other: _nameOf(closedBy),
        name: _name,
      ),
    _ => _l10n.checkinsNoAnswer(name: _name),
  };

  /// The same in a list, below the name.
  String get line => switch (question) {
    Checkin(isOpen: true, reachable: false) => _l10n.checkinsPhoneOutOfReach,
    Checkin(isOpen: true) => waiting,
    Checkin(isExpired: true) => _l10n.checkinsDidNotAnswer,
    _ => _ending,
  };

  /// "5 dakikadır yanıt yok"
  String get waiting =>
      format.now.difference(question.askedAt) < const Duration(minutes: 1)
      ? _l10n.checkinsJustAsked
      : _l10n.checkinsNoAnswerSince(since: format.since(question.askedAt));

  /// From the first question to the end, or to what comes next.
  List<QuestionStep> get steps {
    final told = [
      for (final step in const [CheckinStep.close, CheckinStep.family])
        ..._told(question.toldIn(step)),
    ];
    final taken = [
      _asked,
      if (question.hasTaken(CheckinStep.louder) && question.shownAt != null)
        _louder(question.isOpen && told.isEmpty ? 'now' : 'past'),
      ...told,
    ];
    if (!question.isOpen) return [...taken, ..._end];
    return [...taken.take(taken.length - 1), taken.last.lit, ..._ahead];
  }

  QuestionStep get _asked {
    final askers = _others(question.fromIds);
    final hasIt = question.shownAt != null;
    final isMineAlone =
        question.kind == CheckinKind.ask && _iAsked && askers.isEmpty;
    return QuestionStep(
      at: question.askedAt,
      text: switch (question.kind) {
        CheckinKind.inactivity => _l10n.checkinsAskedQuiet,
        CheckinKind.tripLate => _l10n.checkinsAskedLate,
        CheckinKind.ask when isMineAlone => _l10n.checkinsYouAsked(
          phone: !question.isOpen ? 'over' : (hasIt ? 'arrived' : 'waiting'),
        ),
        CheckinKind.ask when _iAsked => _l10n.checkinsYouAndAsked(
          names: _meAnd(askers),
        ),
        CheckinKind.ask => _l10n.checkinsTheyAsked(
          n: askers.length,
          names: _names(askers),
        ),
      },
      detail: isMineAlone || !question.isOpen
          ? null
          : hasIt
          ? _l10n.checkinsArrivedThere
          : _l10n.checkinsNotYet,
      people: askers,
    );
  }

  QuestionStep _louder(String when) => QuestionStep(
    at: question.timeOf(CheckinStep.louder),
    text: question.loud
        ? _l10n.checkinsLouder(when: when)
        : _l10n.checkinsAgain(when: when),
    state: when == 'ahead' ? FbTimeState.open : FbTimeState.past,
  );

  /// One line for everybody who heard it at the same moment.
  Iterable<QuestionStep> _told(
    List<CheckinTold> told, {
    FbTimeState state = FbTimeState.past,
  }) sync* {
    final waves = told
        .sortedBy((one) => one.at)
        .splitBetween(
          (one, next) =>
              next.at.difference(one.at) > const Duration(seconds: 5),
        );
    for (final wave in waves) {
      final ids = {for (final one in wave) one.memberId};
      final others = _named(ids);
      final isEverybody =
          others.length > 1 &&
          !question.firstIds.any(ids.contains) &&
          _notYet(until: wave.last.at).isEmpty;
      final still = [
        for (final member in others)
          if (wave.any(
            (one) => one.memberId == member.id && one.reachedAt == null,
          ))
            member,
      ];
      final who = _who(ids, others);
      final nobodyHasIt = who == _Who.others && still.length == others.length;
      yield QuestionStep(
        at: wave.first.at,
        text: nobodyHasIt
            ? _l10n.checkinsNotTold(
                when: _isOver ? 'over' : 'now',
                n: others.length,
                names: _names(others),
              )
            : isEverybody
            ? _l10n.checkinsAllWereTold
            : switch (who) {
                _Who.me => _l10n.checkinsYouWereTold,
                _Who.meAndOthers => _l10n.checkinsYouAndWereTold(
                  names: _meAnd(others),
                ),
                _Who.others => _l10n.checkinsWasTold(
                  n: others.length,
                  names: _names(others),
                ),
              },
        // The text has named all of them already.
        detail: _isOver || nobodyHasIt && others.length > 1
            ? null
            : _notReached(still, of: others),
        people: others,
        state: state,
      );
    }
  }

  bool get _isOver => !question.isOpen && !question.isCallForHelp;

  String? _notReached(List<Member> still, {required List<Member> of}) {
    if (still.isEmpty) return null;
    return of.length == 1
        ? _l10n.checkinsNotYet
        : _l10n.checkinsNotYetFor(n: still.length, names: _names(still));
  }

  Iterable<QuestionStep> get _ahead sync* {
    // A phone that cannot be reached will not ring, however loud the question gets.
    if (!question.hasTaken(CheckinStep.louder) && question.reachable) {
      yield _louder('ahead');
    }
    final rest = _notYet();
    if (!question.hasTaken(CheckinStep.close)) {
      final first = {
        for (final id in question.firstIds)
          if (family.member(id)?.isActive ?? false) id,
      };
      if (first.isNotEmpty) {
        yield _willHear(first, CheckinStep.close);
        rest.removeAll(first);
      } else if (question.kind != CheckinKind.tripLate) {
        // Nobody is chosen to hear it first, so everybody does. Of a trip I only see who
        // follows it when I do as well.
        yield* _everybody(rest, CheckinStep.close);
        return;
      }
    }
    if (!question.hasTaken(CheckinStep.family)) {
      yield* _everybody(rest, CheckinStep.family);
    }
  }

  Iterable<QuestionStep> _everybody(Set<String> rest, CheckinStep step) sync* {
    if (rest.isEmpty) {
      // Nobody but whoever asked. In step 3 they hear it as well.
      if (step == CheckinStep.close) yield _willHear({family.myId}, step);
      return;
    }
    yield rest.length == 1
        ? _willHear(rest, step)
        : QuestionStep(
            at: question.timeOf(step),
            text: _l10n.checkinsAllWillHear,
            people: _others(rest),
            state: FbTimeState.open,
          );
  }

  QuestionStep _willHear(Set<String> ids, CheckinStep step) {
    final others = _named(ids);
    return QuestionStep(
      at: question.timeOf(step),
      text: switch (_who(ids, others)) {
        _Who.me => _l10n.checkinsYouWillHear,
        _Who.meAndOthers => _l10n.checkinsYouAndWillHear(names: _meAnd(others)),
        _Who.others => _l10n.checkinsWillHear(
          n: others.length,
          names: _names(others),
        ),
      },
      people: others,
      state: FbTimeState.open,
    );
  }

  Iterable<QuestionStep> get _end sync* {
    final by = question.closedBy;
    final speaks =
        question.endedBy == CheckinEnd.answer ||
        question.endedBy == CheckinEnd.sos;
    yield QuestionStep(
      at: question.endedAt ?? question.askedAt.add(const Duration(hours: 12)),
      text: _ending,
      people: [
        if (speaks)
          ?person
        else if (by != null && by != family.myId)
          ?family.member(by),
      ],
      state: question.state == CheckinState.help
          ? FbTimeState.alarm
          : FbTimeState.open,
    );
    yield* _told(question.helpers, state: FbTimeState.open);
  }

  String get _ending {
    final words = question.answerNote;
    final by = question.closedBy;
    final isMe = by == family.myId;
    return switch (question.endedBy) {
      CheckinEnd.answer when words != null => _l10n.checkinsQuote(note: words),
      CheckinEnd.answer when question.state == CheckinState.help =>
        _l10n.checkinsHelp,
      CheckinEnd.answer => _l10n.checkinsOk,
      CheckinEnd.activity => _l10n.checkinsUsedPhone,
      CheckinEnd.arrival => _l10n.checkinsArrived,
      CheckinEnd.sos => _l10n.checkinsSosStarted,
      CheckinEnd.withdrawn when isMe => _l10n.checkinsYouTookBack,
      CheckinEnd.withdrawn when by == null => _l10n.checkinsTakenBack,
      CheckinEnd.withdrawn => _l10n.checkinsTakenBackBy(name: _nameOf(by!)),
      CheckinEnd.settled when isMe => _l10n.checkinsYouSettled,
      CheckinEnd.settled => _l10n.checkinsSettledBy(name: _nameOf(by ?? '')),
      null => _l10n.checkinsLapsed,
    };
  }

  /// Everybody in the family who has not heard it, without the person themselves and
  /// without whoever asked: they know it anyway.
  Set<String> _notYet({DateTime? until}) {
    final knows = {
      question.toId,
      ...question.fromIds,
      for (final one in question.told)
        if (until == null || !one.at.isAfter(until)) one.memberId,
    };
    return {
      for (final member in family.active)
        if (!knows.contains(member.id)) member.id,
    };
  }

  /// Whom to name of these. Whoever asked only if there is nobody else.
  List<Member> _named(Set<String> ids) {
    final others = _others(ids.difference(question.fromIds.toSet()));
    return others.isEmpty && !ids.contains(family.myId) ? _others(ids) : others;
  }

  _Who _who(Set<String> ids, List<Member> others) {
    if (others.isEmpty) return _Who.me;
    return ids.contains(family.myId) && !_iAsked
        ? _Who.meAndOthers
        : _Who.others;
  }

  /// Without me, and without whoever is no longer in the family.
  List<Member> _others(Iterable<String> ids) => [
    for (final id in ids)
      if (id != family.myId) ?family.member(id),
  ];

  String _names(List<Member> people) => people.isEmpty
      ? _l10n.checkinsSomebody
      : format.names([for (final member in people) member.name]);

  String _meAnd(List<Member> others) => format.names([
    _l10n.checkinsYou,
    for (final member in others) member.name,
  ]);

  String _nameOf(String id) =>
      format.isolate(family.member(id)?.name ?? _l10n.checkinsSomebody);
}

enum _Who { me, meAndOthers, others }
