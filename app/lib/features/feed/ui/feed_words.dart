import 'package:fambrella/features/feed/data/feed.dart';
import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What a line says: first the thing, below it what happened. Who it was is told by the
/// faces at the end, so no name has to fit into a sentence.
@immutable
class FeedWords {
  const FeedWords(
    this.title, {
    this.detail,
    this.tone,
    this.moodLevel,
    this.link,
  });

  final String title;
  final String? detail;

  /// Colours [detail] when nobody should overlook it.
  final FbTone? tone;

  /// Its face stands before the person.
  final int? moodLevel;

  /// Where a tap leads.
  final String? link;
}

/// Knows every type of `docs/api/core.md`, "What is in the feed".
class FeedWriter {
  const FeedWriter(this._format, this._family);

  final FbFormat _format;
  final FamilyState _family;

  L10n get _l10n => _format.l10n;

  FeedWords write(FeedLine line) {
    try {
      return _known(line) ?? _unknown(line);
    } on FormatException {
      return _unknown(line);
    }
  }

  /// Whose faces stand at the end.
  Set<String> peopleOf(FeedLine line) {
    final FeedEntry(:type, :actorId, :subjectId) = line.first;
    return switch (type) {
      // Who closed the question, and whose it was.
      'checkin.settled' => {?actorId, ?subjectId},
      'siren.rung' => {?(subjectId == _family.myId ? actorId : subjectId)},
      _ => line.people,
    };
  }

  FeedWords? _known(FeedLine line) {
    final FeedLine(:type, :end, first: entry) = line;
    final FeedEntry(:data) = entry;
    final n = line.entries.length;
    final who = _who(line);
    return switch (type) {
      'member.joined' => FeedWords(
        _all(line, 'name'),
        detail: _l10n.feedJoined(n: n),
        link: n == 1 ? _member(entry) : null,
      ),
      'member.left' => FeedWords(
        data.str('name'),
        detail: entry.actorId == null || entry.actorId == entry.subjectId
            ? _l10n.feedMemberLeft
            : _l10n.feedMemberRemoved,
      ),
      'member.role' => FeedWords(
        _family.member(entry.subjectId ?? '')?.name ?? _l10n.feedRole,
        detail: _l10n.feedNewRole(
          role: data.choice('role', Role.values, or: Role.adult).text(_l10n),
        ),
        link: _member(entry),
      ),
      'place.added' => FeedWords(
        n == 1 ? _place(data) : _all(line, 'name'),
        detail: _l10n.feedPlaceAdded(n: n),
        link: n == 1 ? _to(entry, Links.place) : '/places',
      ),
      'place.arrived' => FeedWords(
        _place(data),
        detail: end == null
            ? null
            : _l10n.feedLeftAt(who: who, time: _clock(end)),
        link: _whereabouts(line),
      ),
      'place.left' => FeedWords(
        _place(data),
        detail: _l10n.feedLeft(who: who),
        link: _whereabouts(line),
      ),
      'trip.started' => _trip(entry, _l10n.feedTripStarted),
      'trip.arrived' => _trip(entry, _l10n.feedTripArrived),
      'trip.ended' => _trip(entry, _l10n.feedTripEnded),
      'checkin.ok' => FeedWords(
        _l10n.feedOk,
        detail: _quote(data.strOrNull('note')),
        link: _to(entry, Links.checkin),
      ),
      'checkin.help' => FeedWords(
        _l10n.feedHelp,
        detail: _quote(data.strOrNull('note')),
        link: _to(entry, Links.checkin),
      ),
      'checkin.unanswered' => FeedWords(
        _l10n.feedQuestion(kind: data.str('kind')),
        detail: data.flag('reachable', or: true)
            ? _l10n.feedNotAnswered(who: who)
            : _l10n.feedUnreachable,
        tone: FbTone.warn,
        link: _to(entry, Links.checkin),
      ),
      'checkin.settled' => FeedWords(
        _l10n.feedSettled,
        link: _to(entry, Links.checkin),
      ),
      'sos.started' => _sos(entry, end),
      'sos.ended' => _sos(entry, entry),
      'siren.rung' => _siren(entry),
      'timer.alerted' => _timer(entry, end),
      'timer.done' => _timer(entry, entry),
      'phone.off' => FeedWords(
        _l10n.feedPhoneOff,
        detail: switch (data.integerOrNull('pct')) {
          _ when end != null => _l10n.feedPhoneOnAt(time: _clock(end)),
          final pct? => _format.battery(pct),
          null => null,
        },
      ),
      'phone.on' => FeedWords(_l10n.feedPhoneOn),
      'dose.missed' => FeedWords(
        _all(line, 'name'),
        detail: _l10n.feedDoseMissed(time: _format.clock(data.time('dueAt'))),
        tone: FbTone.warn,
        link: _to(entry, Links.med, key: 'medId'),
      ),
      'dose.late' => FeedWords(
        _all(line, 'name'),
        detail: _l10n.feedDoseLate(time: _format.clock(data.time('dueAt'))),
        link: _to(entry, Links.med, key: 'medId'),
      ),
      'med.low' => FeedWords(
        _all(line, 'name'),
        detail: n == 1
            ? _l10n.feedMedLow(n: data.integer('daysLeft'))
            : _l10n.feedMedsLow,
        link: _to(entry, Links.med),
      ),
      'mood.set' => FeedWords(
        _quote(data.strOrNull('note')) ??
            _l10n.moodLevel(level: '${data.integer('level')}'),
        moodLevel: data.integer('level').clamp(1, 5),
        link: Links.mood,
      ),
      'event.added' when n > 1 => FeedWords(
        _all(line, 'title'),
        detail: _l10n.feedEventsAdded(n: n),
        link: '/calendar',
      ),
      'event.added' => FeedWords(
        data.str('title'),
        detail: _l10n.feedEventAdded(when: _when(data)),
        link: _to(entry, Links.event),
      ),
      'event.changed' => FeedWords(
        data.str('title'),
        detail: _l10n.feedEventChanged(when: _when(data)),
        link: _to(entry, Links.event),
      ),
      'event.removed' => FeedWords(
        data.str('title'),
        detail: _l10n.feedEventRemoved(when: _when(data)),
      ),
      'list.done' => FeedWords(
        data.str('title'),
        detail: _l10n.feedListDone(n: data.integer('count')),
        link: _to(entry, Links.list),
      ),
      'task.done' => FeedWords(
        _all(line, 'text'),
        detail: _l10n.feedTaskDone(n: n),
        link: _to(entry, Links.list, key: 'listId'),
      ),
      _ => null,
    };
  }

  /// From a newer server: whatever it is called, and how to read more.
  FeedWords _unknown(FeedLine line) {
    final data = line.first.data;
    final name = [
      for (final key in const ['title', 'name', 'text'])
        if (data[key] case final String text when text.isNotEmpty) text,
    ].firstOrNull;
    return FeedWords(name ?? _l10n.feedUnknown, detail: _l10n.feedUnknownHint);
  }

  FeedWords _trip(FeedEntry entry, String detail) => FeedWords(
    entry.data.str('name'),
    detail: detail,
    link: _to(entry, Links.trip),
  );

  FeedWords _sos(FeedEntry start, FeedEntry? end) {
    final by = end?.data.strOrNull('endedBy');
    return FeedWords(
      _l10n.feedSos(kind: start.data.str('kind')),
      detail: end == null
          ? _both(start.data.strOrNull('place'), _l10n.feedOngoing)
          : _both(
              _l10n.feedSosEnded(
                reason: end.data.str('reason'),
                time: _clock(end),
              ),
              // Nobody can end the SOS of somebody else without being seen.
              by == null || by == start.subjectId
                  ? null
                  : switch (_family.member(by)?.name) {
                      final name? => _l10n.feedEndedBy(
                        name: _format.isolate(name),
                      ),
                      null => null,
                    },
            ),
      tone: end == null ? FbTone.sos : null,
      link: _to(start, Links.sos),
    );
  }

  FeedWords _siren(FeedEntry entry) {
    final isForMe = entry.subjectId == _family.myId;
    final who = isForMe ? 'me' : 'other';
    final isAnswered = entry.data.flag('answered');
    return FeedWords(
      isForMe ? _l10n.feedSirenForMe : _l10n.feedSirenByMe,
      detail: _both(
        _quote(entry.data.strOrNull('message')),
        isAnswered
            ? _l10n.feedAnswered(who: who)
            : _l10n.feedNotAnswered(who: who),
      ),
      tone: isAnswered ? null : FbTone.warn,
    );
  }

  FeedWords _timer(FeedEntry start, FeedEntry? end) => FeedWords(
    start.data.strOrNull('note') ?? _l10n.feedTimer,
    detail: end == null
        ? _l10n.feedTimerAlerted
        : _l10n.feedTimerDone(time: _clock(end)),
    tone: end == null ? FbTone.warn : null,
    link: _to(start, Links.timer),
  );

  /// The form of the verb: I, we, they, or somebody.
  String _who(FeedLine line) =>
      switch ((line.people.contains(_family.myId), line.people.length > 1)) {
        (true, true) => 'us',
        (true, false) => 'me',
        (false, true) => 'them',
        (false, false) => 'other',
      };

  String _clock(FeedEntry entry) => _format.clock(entry.at);

  String _when(Json data) {
    final startsAt = data.time('startsAt');
    return data.flag('allDay')
        ? _format.day(startsAt)
        : _format.moment(startsAt);
  }

  String? _quote(String? note) =>
      note == null ? null : _l10n.feedQuote(note: note);

  /// Both parts, or the one there is.
  static String? _both(String? a, String? b) {
    final parts = [?a, ?b];
    return parts.isEmpty ? null : parts.join(' · ');
  }

  String _all(FeedLine line, String key) =>
      _format.names([for (final entry in line.entries) entry.data.str(key)]);

  static final _standardPlaces = {
    for (final language in FbLanguage.values)
      ...switch (FbFormat(language).l10n) {
        final l => {l.corePlaceHome, l.corePlaceSchool, l.corePlaceWork},
      },
  };

  /// "Ev" is "Home" on a phone in English. A name the family has chosen stays.
  String _place(Json data) {
    final name = data.str('name');
    if (!_standardPlaces.contains(name)) return name;
    return switch (data.choice('kind', PlaceKind.values, or: PlaceKind.other)) {
      PlaceKind.home => _l10n.corePlaceHome,
      PlaceKind.school => _l10n.corePlaceSchool,
      PlaceKind.work => _l10n.corePlaceWork,
      PlaceKind.other => name,
    };
  }

  /// The day of one person, or the place where several were.
  String? _whereabouts(FeedLine line) => line.people.length == 1
      ? Links.memberHistory(line.people.single)
      : _to(line.first, Links.place);

  String? _member(FeedEntry entry) =>
      switch (_family.member(entry.subjectId ?? '')) {
        final member? => Links.member(member.id),
        null => null,
      };

  static String? _to(
    FeedEntry entry,
    String Function(String id) link, {
    String? key,
  }) => switch (key == null ? entry.thingId : entry.data[key]) {
    final String id => link(id),
    _ => null,
  };
}
