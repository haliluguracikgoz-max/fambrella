import 'package:fambrella/features/feed/data/feed.dart';
import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What a line says: first what or where, below it what became of it. Who it was is told
/// by the faces at the end, so no name has to fit into a sentence.
@immutable
class FeedWords {
  const FeedWords(
    this.title, {
    this.detail,
    this.titleTone,
    this.detailTone,
    this.moodLevel,
    this.link,
  });

  final String title;
  final String? detail;

  /// Red for what is still going on, yellow for what went wrong and is over.
  final FbTone? titleTone;
  final FbTone? detailTone;

  /// Its face stands before the person.
  final int? moodLevel;

  /// Where a tap on the words leads.
  final String? link;
}

/// Knows every type of `docs/api/core.md`, "What is in the feed".
class FeedWriter {
  const FeedWriter(this._format, this._family, {this.former = const {}});

  final FbFormat _format;
  final FamilyState _family;

  /// Who has left the family, but is still in the list.
  final Map<String, FormerMember> former;

  L10n get _l10n => _format.l10n;

  /// Null for what only a newer app understands: it is left out.
  FeedWords? write(FeedLine line) {
    try {
      return _write(line);
    } on FormatException {
      return null;
    }
  }

  /// Whose faces stand at the end.
  Set<String> peopleOf(FeedLine line) {
    final FeedEntry(:type, :actorId, :subjectId) = line.first;
    return switch (type) {
      'checkin.settled' => {?actorId},
      // For whom the siren was, or who sounded it for me.
      'siren.rung' => {?(subjectId == _family.myId ? actorId : subjectId)},
      _ => line.people,
    };
  }

  FeedWords? _write(FeedLine line) {
    final FeedLine(:type, :end, first: entry) = line;
    final FeedEntry(:data) = entry;
    final n = line.entries.length;
    final who = _who(line);
    return switch (type) {
      'member.joined' => FeedWords(
        _format.names(_all(line, 'name')),
        detail: _l10n.feedJoined(n: n),
        link: n == 1 ? _member(entry) : null,
      ),
      'member.left' => FeedWords(
        data.str('name'),
        detail: entry.actorId == null || entry.actorId == entry.subjectId
            ? _l10n.feedMemberLeft
            : _l10n.feedMemberRemoved,
      ),
      'member.role' => switch (_nameOf(entry.subjectId)) {
        null => null,
        final name => FeedWords(
          name,
          detail: _l10n.feedNewRole(role: data.str('role')),
          link: _member(entry),
        ),
      },
      'place.added' => FeedWords(
        n == 1 ? _place(data) : _things(line, 'name'),
        detail: _l10n.feedPlaceAdded(n: n),
        link: n == 1 ? _to(entry, Links.place) : '/places',
      ),
      'place.arrived' => FeedWords(
        _place(data),
        detail: end == null
            ? null
            : _l10n.feedLeftAt(who: who, time: _format.clock(end.at)),
        link: _whereabouts(line),
      ),
      'place.left' => FeedWords(
        _place(data),
        detail: _l10n.feedLeft(who: who),
        link: _whereabouts(line),
      ),
      'trip.started' ||
      'trip.arrived' ||
      'trip.ended' => _trip(line, end ?? entry, who),
      'checkin.ok' => FeedWords(
        _l10n.feedOk,
        detail: _quote(data.strOrNull('note')),
        link: _to(entry, Links.checkin),
      ),
      'checkin.help' => FeedWords(
        _l10n.feedHelp,
        titleTone: end == null ? _toneOf(entry) : null,
        detail: _both(
          _quote(data.strOrNull('note')),
          end == null ? null : _sentence(_l10n.feedOkAt(time: _endOf(line))),
        ),
        link: _to(entry, Links.checkin),
      ),
      'checkin.unanswered' => FeedWords(
        _l10n.feedQuestion,
        detail: data.flag('reachable', or: true)
            ? _l10n.feedNotAnswered(who: who)
            : _l10n.feedUnreachable,
        detailTone: FbTone.warn,
        link: _to(entry, Links.checkin),
      ),
      'checkin.settled' => FeedWords(
        _l10n.feedSettled,
        // One says so, the other has not: that must not be overlooked.
        detail: switch (_nameOf(entry.subjectId)) {
          final name? when entry.subjectId != _family.myId =>
            _l10n.feedNotAnsweredBy(name: _format.isolate(name)),
          _ => _l10n.feedNotAnswered(who: who),
        },
        detailTone: FbTone.warn,
        link: _to(entry, Links.checkin),
      ),
      'sos.started' || 'sos.ended' => FeedWords(
        _l10n.feedSos,
        detail: type == 'sos.started' && end == null
            ? _l10n.feedOngoing
            : _sentence(_l10n.feedOver(time: _endOf(line))),
        detailTone: type == 'sos.started' && end == null ? FbTone.sos : null,
        link: _to(entry, Links.sos),
      ),
      'siren.rung' =>
        data.flag('answered')
            ? FeedWords(
                _l10n.feedSiren,
                detail: _quote(data.strOrNull('message')),
              )
            : FeedWords(
                _l10n.feedSiren,
                detail: _l10n.feedNotHeard,
                detailTone: FbTone.warn,
              ),
      'timer.alerted' || 'timer.done' => FeedWords(
        data.strOrNull('note') ?? _l10n.feedTimeUp,
        detail: type == 'timer.alerted' && end == null
            ? _l10n.feedNoAnswer
            : _sentence(_l10n.feedOkAt(time: _endOf(line))),
        detailTone: type == 'timer.alerted' && end == null
            ? _toneOf(entry)
            : null,
        link: _to(entry, Links.timer),
      ),
      'phone.off' => FeedWords(
        _l10n.feedPhone,
        detail: end != null
            ? _sentence(_l10n.feedPhoneOnAt(time: _endOf(line)))
            : switch (data.integerOrNull('pct')) {
                null => _l10n.feedPhoneOff,
                final pct => _l10n.feedPhoneOffAt(level: _format.percent(pct)),
              },
        link: _member(entry),
      ),
      'phone.on' => FeedWords(
        _l10n.feedPhone,
        detail: _l10n.feedPhoneOn,
        link: _member(entry),
      ),
      'dose.missed' => FeedWords(
        _things(line, 'name'),
        detail: _l10n.feedDoseMissed(time: _format.clock(data.time('dueAt'))),
        detailTone: FbTone.warn,
        link: _to(entry, Links.med, key: 'medId'),
      ),
      'dose.late' => FeedWords(
        _things(line, 'name'),
        detail: _l10n.feedDoseLate(time: _format.clock(data.time('dueAt'))),
        link: _to(entry, Links.med, key: 'medId'),
      ),
      'med.low' => FeedWords(
        _things(line, 'name'),
        detail: n == 1
            ? _l10n.feedMedLow(n: data.integer('daysLeft'))
            : _l10n.feedMedsLow,
        link: _to(entry, Links.med),
      ),
      'mood.set' => FeedWords(
        _quote(data.strOrNull('note')) ?? _l10n.feedMood,
        moodLevel: data.integer('level').clamp(1, 5),
        link: Links.mood,
      ),
      'event.added' when n > 1 => FeedWords(
        _things(line, 'title'),
        detail: _l10n.feedEventsAdded(n: n),
        link: '/calendar',
      ),
      'event.added' => FeedWords(
        data.str('title'),
        detail: _sentence(_when(data)),
        link: _to(entry, Links.event),
      ),
      'event.changed' => FeedWords(
        data.str('title'),
        detail: data.flag('allDay')
            ? _l10n.feedEventNewDay(day: _when(data))
            : _l10n.feedEventNewTime(time: _when(data)),
        link: _to(entry, Links.event),
      ),
      'event.removed' => FeedWords(
        data.str('title'),
        detail: _l10n.feedEventRemoved,
      ),
      'list.done' => FeedWords(
        data.str('title'),
        detail: _l10n.feedListDone(n: data.integer('count')),
        link: _to(entry, Links.list),
      ),
      'task.done' => FeedWords(
        _things(line, 'text'),
        detail: _l10n.feedTaskDone(n: n),
        link: _to(entry, Links.list, key: 'listId'),
      ),
      _ => null,
    };
  }

  /// [last] is what is known last about the trip, or its only entry.
  FeedWords _trip(FeedLine line, FeedEntry last, String who) {
    final time = line.end == null ? null : _endOf(line);
    return FeedWords(
      // A point on the map may have no name.
      line.first.data.strOrNull('name') ?? _l10n.feedTrip,
      detail: _sentence(switch (last.type) {
        'trip.started' => _l10n.feedTripStarted(who: who),
        'trip.arrived' when time != null => _l10n.feedTripArrivedAt(
          who: who,
          time: time,
        ),
        'trip.arrived' => _l10n.feedTripArrived(who: who),
        _ when time != null => _l10n.feedOver(time: time),
        _ => _l10n.feedTripOver,
      }),
      link: _to(line.first, Links.trip),
    );
  }

  /// Red while somebody may still be waiting for help. After a day it is over, even if
  /// nobody said so.
  FbTone _toneOf(FeedEntry entry) =>
      _format.now.difference(entry.at) < const Duration(days: 1)
      ? FbTone.sos
      : FbTone.warn;

  /// The form of the verb: I, we, they, or somebody.
  String _who(FeedLine line) =>
      switch ((line.people.contains(_family.myId), line.people.length > 1)) {
        (true, true) => 'us',
        (true, false) => 'me',
        (false, true) => 'them',
        (false, false) => 'other',
      };

  String? _nameOf(String? id) =>
      _family.member(id ?? '')?.name ?? former[id]?.name;

  /// "14:20", and with its day when the end was not on the day of the beginning.
  String _endOf(FeedLine line) {
    final at = (line.end ?? line.first).at;
    if (DateUtils.isSameDay(at.toLocal(), line.at.toLocal())) {
      return _format.clock(at);
    }
    return DateUtils.isSameDay(at.toLocal(), _format.now)
        ? _l10n.coreDayTime(day: _l10n.coreToday, time: _format.clock(at))
        : _format.moment(at);
  }

  String _when(Json data) {
    final startsAt = data.time('startsAt');
    return data.flag('allDay')
        ? _format.day(startsAt)
        : _format.moment(startsAt);
  }

  String _sentence(String text) => _format.sentence(text);

  String? _quote(String? note) =>
      note == null ? null : _l10n.feedQuote(note: note);

  /// Both parts, or the one there is.
  static String? _both(String? a, String? b) {
    final parts = [?a, ?b];
    return parts.isEmpty ? null : parts.join(' · ');
  }

  static List<String> _all(FeedLine line, String key) => [
    for (final entry in line.entries) entry.data.str(key),
  ];

  /// Up to three things by name. How many there are stands below them.
  String _things(FeedLine line, String key) {
    final names = _all(line, key);
    if (names.length <= 3) return _format.names(names);
    final comma = _format.language.isRtl ? '، ' : ', ';
    return '${names.take(3).join(comma)}$comma…';
  }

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
      switch (_family.member(entry.personId ?? '')) {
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
