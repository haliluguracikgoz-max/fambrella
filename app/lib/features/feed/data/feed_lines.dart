import 'package:collection/collection.dart';
import 'package:fambrella/features/feed/data/feed.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One line of "Akış": an entry, or several that belong together.
@immutable
class FeedLine {
  const FeedLine(this.entries, {this.end});

  /// All of the same type. The first gives the line its time and its place.
  final List<FeedEntry> entries;

  /// What ended it: "22:05 ayrıldınız", "07:10 açıldı".
  final FeedEntry? end;

  FeedEntry get first => entries.first;
  String get id => first.id;
  String get type => first.type;
  DateTime get at => first.at;
  DateTime get day => _dayOf(at);

  /// Everybody it is about, each once.
  Set<String> get people => {for (final entry in entries) ?entry.personId};
}

/// A day and what happened then, the newest first.
typedef FeedDay = ({DateTime day, List<FeedLine> lines});

/// Turns the entries, the newest first, into what a family reads in the evening:
///
/// - an end stands below its beginning: "Kuzguncuk", "22:05 ayrıldınız";
/// - an answer takes the place of the news that nobody had answered;
/// - who comes and goes together is one line;
/// - several things of the same kind in a row are one line.
///
/// In an app without [health] nothing is said about it, whatever other phones report.
List<FeedDay> foldFeed(
  List<FeedEntry> entries, {
  bool health = FbBuild.health,
}) {
  final shown = health
      ? entries
      : [...entries.where((entry) => !_health.contains(entry.kind))];
  final lines = _together(_paired(_current(shown).reversed))
    ..sort((a, b) => a.first.isOlderThan(b.first) ? 1 : -1);
  return [
    for (final MapEntry(key: day, value: ofDay) in groupBy(
      lines,
      (line) => line.day,
    ).entries)
      (day: day, lines: _inARow(ofDay)),
  ];
}

const _health = {'dose', 'med', 'mood'};

DateTime _dayOf(DateTime time) => DateUtils.dateOnly(time.toLocal());

/// Later news about the same thing, and what they make superfluous.
const _outdates = {
  'checkin.ok': 'checkin.unanswered',
  'checkin.help': 'checkin.unanswered',
  'checkin.settled': 'checkin.unanswered',
  'dose.late': 'dose.missed',
  'trip.arrived': 'trip.started',
  'trip.ended': 'trip.started',
};

List<FeedEntry> _current(List<FeedEntry> newestFirst) {
  final outdated = <(String, Object?)>{};
  final current = <FeedEntry>[];
  for (final entry in newestFirst) {
    if (outdated.contains((entry.type, entry.thingId))) continue;
    if (_outdates[entry.type] case final type?) {
      outdated.add((type, entry.thingId));
    }
    current.add(entry);
  }
  return current;
}

/// What ends something, and what it ends.
const _ends = {
  'place.left': 'place.arrived',
  'phone.on': 'phone.off',
  'sos.ended': 'sos.started',
  'timer.done': 'timer.alerted',
};

List<FeedLine> _paired(Iterable<FeedEntry> asItHappened) {
  final lines = <FeedLine>[];
  for (final entry in asItHappened) {
    // Yesterday's arrival is closed: who leaves home in the morning is news of today.
    // An alarm is not, it must never look as if it was still going on.
    final isAlarm = entry.type == 'sos.ended' || entry.type == 'timer.done';
    final i = lines.lastIndexWhere(
      (line) =>
          line.type == _ends[entry.type] &&
          line.end == null &&
          line.first.personId == entry.personId &&
          line.first.thingId == entry.thingId &&
          (isAlarm || line.day == _dayOf(entry.at)),
    );
    if (i < 0) {
      lines.add(FeedLine([entry]));
    } else {
      lines[i] = FeedLine(lines[i].entries, end: entry);
    }
  }
  return lines;
}

/// How far apart people come and go who do it together.
bool _isClose(FeedEntry a, FeedEntry b) =>
    a.at.difference(b.at).abs() <= const Duration(minutes: 10);

List<FeedLine> _together(List<FeedLine> asItHappened) {
  final lines = <FeedLine>[];
  for (final line in asItHappened) {
    if (_isDoubleArrival(line, asItHappened)) continue;
    final i = line.type != 'place.arrived' && line.type != 'place.left'
        ? -1
        : lines.lastIndexWhere((other) => _areTogether(other, line));
    if (i < 0) {
      lines.add(line);
    } else {
      final others = lines[i];
      final (a, b) = (others.end, line.end);
      lines[i] = FeedLine([
        ...others.entries,
        ...line.entries,
      ], end: a != null && b != null && b.isOlderThan(a) ? a : b);
    }
  }
  return lines;
}

bool _areTogether(FeedLine a, FeedLine b) {
  final (endA, endB) = (a.end, b.end);
  return a.type == b.type &&
      a.day == b.day &&
      a.first.thingId == b.first.thingId &&
      _isClose(a.first, b.first) &&
      (endA == null || endB == null ? endA == endB : _isClose(endA, endB)) &&
      a.people.intersection(b.people).isEmpty;
}

/// Who arrives at the place they were travelling to arrives once, not twice.
bool _isDoubleArrival(FeedLine line, List<FeedLine> all) =>
    line.type == 'trip.arrived' &&
    all.any(
      (other) =>
          other.type == 'place.arrived' &&
          other.first.personId == line.first.personId &&
          other.first.data['name'] == line.first.data['name'] &&
          _isClose(other.first, line.first),
    );

/// Lines with the same kind that follow each other within an hour are one.
Object? _kindOf(FeedLine line) {
  final entry = line.first;
  return switch (line.type) {
    'member.joined' => line.type,
    'place.added' ||
    'event.added' ||
    'task.done' ||
    'med.low' => (line.type, entry.personId),
    'dose.missed' ||
    'dose.late' => (line.type, entry.personId, entry.data['dueAt']),
    'checkin.ok' when entry.data['note'] == null => (line.type, entry.personId),
    _ => null,
  };
}

List<FeedLine> _inARow(List<FeedLine> newestFirst) {
  final lines = <FeedLine>[];
  for (final line in newestFirst) {
    final above = lines.lastOrNull;
    final kind = _kindOf(line);
    if (above != null &&
        kind != null &&
        kind == _kindOf(above) &&
        above.entries.last.at.difference(line.at) <= const Duration(hours: 1)) {
      lines.last = FeedLine([...above.entries, ...line.entries]);
    } else {
      lines.add(line);
    }
  }
  return lines;
}
