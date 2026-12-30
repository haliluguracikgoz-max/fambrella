import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// How the connection was on one day.
@immutable
class LinkDay {
  const LinkDay(this.day, {this.drops = 0, this.away = Duration.zero});

  final DateTime day;

  /// How often it was gone, and how long all in all.
  final int drops;
  final Duration away;
}

/// The last days of the permanent connection, read from the diary of the phone: when
/// nobody could have reached this phone.
@immutable
class LinkDays {
  const LinkDays({
    required this.days,
    required this.drops,
    required this.longest,
  });

  /// [diary] with the newest line first, as `FbCore.linkDiary` hands it out.
  factory LinkDays.read(List<LinkDiaryEntry> diary, {required DateTime now}) {
    final lines = diary.reversed.toList();
    final today = DateTime(now.year, now.month, now.day);
    if (lines.isEmpty) {
      return LinkDays(days: [LinkDay(today)], drops: 0, longest: Duration.zero);
    }
    final gone = [
      for (final one in _outages(lines, now))
        if (one.until.difference(one.from) >= _noticed) one,
    ];
    final first = lines.first.at;
    final days = <LinkDay>[];
    for (var back = 0; back < _shown; back++) {
      final day = DateTime(now.year, now.month, now.day - back);
      final next = DateTime(now.year, now.month, now.day - back + 1);
      // Nothing is said about days of which the diary does not know.
      if (!next.isAfter(first)) break;
      var drops = 0;
      var away = Duration.zero;
      for (final (:from, :until) in gone) {
        final start = from.isBefore(day) ? day : from;
        final end = until.isAfter(next) ? next : until;
        if (!end.isAfter(start)) continue;
        drops++;
        away += end.difference(start);
      }
      days.add(LinkDay(day, drops: drops, away: away));
    }
    final since = days.last.day;
    final counted = [
      for (final one in gone)
        if (one.until.isAfter(since)) one.until.difference(one.from),
    ];
    return LinkDays(
      days: days,
      drops: counted.length,
      longest: counted.fold(Duration.zero, (a, b) => a > b ? a : b),
    );
  }

  static const _shown = 7;

  /// From Wi-Fi to the mobile network it takes a moment every time. What is sent
  /// meanwhile arrives right after it, so nobody has to hear of it.
  static const _noticed = Duration(minutes: 2);

  /// Today first, seven at most.
  final List<LinkDay> days;

  /// All of these days together.
  final int drops;
  final Duration longest;

  /// The day on which it was gone the longest. Null when it never was.
  LinkDay? get worst => days
      .where((day) => day.drops > 0)
      .fold(
        null,
        (worst, day) => worst == null || day.away > worst.away ? day : worst,
      );

  static Iterable<({DateTime from, DateTime until})> _outages(
    List<LinkDiaryEntry> lines,
    DateTime now,
  ) sync* {
    DateTime? since;
    // While the person has stopped the protection nothing is missing.
    var isWanted = true;
    for (final LinkDiaryEntry(:at, :event, :detail) in lines) {
      switch (event) {
        case 'connected':
          if (since != null) yield (from: since, until: at);
          since = null;
          isWanted = true;
        case 'dropped' || 'refused' || 'failed':
          if (isWanted) since ??= at;
        case 'gap' when isWanted:
          // The phone had ended the app, so many minutes before this line.
          final minutes = int.tryParse(detail?.split(' ').first ?? '') ?? 0;
          final from = at.subtract(Duration(minutes: minutes));
          if (since == null || from.isBefore(since)) since = from;
        case 'paused' || 'pause goes on' || 'signed out':
          if (since != null) yield (from: since, until: at);
          since = null;
          isWanted = false;
        case 'resumed' || 'pause interrupted' || 'signed in':
          isWanted = true;
          since ??= at;
      }
    }
    if (since != null) yield (from: since, until: now);
  }
}
