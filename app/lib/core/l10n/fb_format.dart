import 'dart:math' as math;

import 'package:clock/clock.dart' as time_source;
import 'package:fambrella/core/l10n/fb_language.dart';
import 'package:fambrella/core/l10n/glue.dart';
import 'package:fambrella/core/l10n/phone_number.dart';
import 'package:fambrella/generated_l10n/l10n.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';

/// Turns times, durations, distances, percentages and names into short text in the
/// person's language. In widgets: `context.format.ago(point.at)`.
///
/// Texts come in the form they have inside a sentence ("dün 14:30"). Use [sentence]
/// when one stands alone at the start of a line. All digits are western, in Arabic too.
class FbFormat {
  FbFormat(this.language, {this.use24h = true, L10n? l10n})
    : l10n = l10n ?? lookupL10n(language.locale);

  final FbLanguage language;
  final L10n l10n;

  /// The clock setting of the phone. Only matters where a 12-hour clock is common.
  final bool use24h;

  static bool _ready = false;

  /// Once, before the first text is formatted.
  static void prepare() {
    if (_ready) return;
    _ready = true;
    initializeDateFormatting();
    DateFormat.useNativeDigitsByDefaultFor('ar', false);
  }

  String get _locale => language.code;
  bool get _twelveHours =>
      !use24h &&
      const {FbLanguage.en, FbLanguage.es, FbLanguage.ar}.contains(language);

  String sentence(String text) => language.sentence(text);

  // Clock and calendar

  /// 14:30, or 2:30 PM.
  String clock(DateTime time) {
    final local = time.toLocal();
    if (!_twelveHours) return DateFormat('HH:mm', 'en').format(local);
    if (language != FbLanguage.es) {
      return glue(DateFormat.jm(_locale).format(local));
    }
    // DateFormat.jm counts to 24 in Spanish, whatever the phone is set to.
    final half = halvesOfTheDay[local.hour ~/ 12];
    return '${DateFormat('h:mm', 'en').format(local)}$noBreakSpace$half';
  }

  /// AM and PM: "a. m.", "p. m." in Spanish.
  List<String> get halvesOfTheDay => [
    for (final half in DateFormat.E(_locale).dateSymbols.AMPMS)
      half.replaceAll('\u202F', noBreakSpace),
  ];

  /// 09:00–22:00
  String clockRange(DateTime from, DateTime to) =>
      '${clock(from)}\u2013${clock(to)}';

  /// [time] in the form of [format]. The first of a month is the only day that is not a
  /// plain number: "1er mars" in French, "1º de março" in Brazilian Portuguese. The
  /// server does the same.
  String written(DateFormat format, DateTime time) {
    final first = switch (language) {
      FbLanguage.fr => "d'er'",
      FbLanguage.pt => "d'º'",
      _ => null,
    };
    if (first == null || time.day != 1) return format.format(time);
    return DateFormat(
      format.pattern!.replaceFirst('d', first),
      format.locale,
    ).format(time);
  }

  /// Today, yesterday, tomorrow, otherwise "Saturday, December 12".
  String day(DateTime time) {
    final named = _namedDay(time);
    return named ?? longDay(time);
  }

  /// "Saturday, December 12", with the year if it is another one and not near.
  String longDay(DateTime time) {
    final local = time.toLocal();
    final format = _needsNoYear(time)
        ? DateFormat.MMMMEEEEd(_locale)
        : DateFormat.yMMMMEEEEd(_locale);
    return glueDate(written(format, local));
  }

  /// "December 12", with the year if it is another one and not near.
  String date(DateTime time) {
    final local = time.toLocal();
    final format = _needsNoYear(time)
        ? DateFormat.MMMMd(_locale)
        : DateFormat.yMMMMd(_locale);
    return glueDate(written(format, local));
  }

  /// "Dec 12", with the year if it is another one and not near.
  String shortDate(DateTime time) {
    final local = time.toLocal();
    final format = _needsNoYear(time)
        ? DateFormat.MMMd(_locale)
        : DateFormat.yMMMd(_locale);
    return glueDate(written(format, local));
  }

  /// "December 30, 2026"
  String fullDate(DateTime time) =>
      glueDate(written(DateFormat.yMMMMd(_locale), time.toLocal()));

  /// "December 2026"
  String month(DateTime time) => DateFormat.yMMMM(_locale).format(time);

  /// "Dec"
  String shortMonth(DateTime time) => DateFormat.LLL(_locale).format(time);

  /// Whether one says "December 30" and not "30 December".
  bool get hasMonthFirst => DateFormat.yMMMMd(_locale).pattern!.startsWith('M');

  /// "Sat". Arabic does not shorten its days, there it is the whole word.
  String shortWeekday(DateTime time) =>
      DateFormat.E(_locale).format(time.toLocal());

  /// The same where seven stand side by side: one letter in Arabic, whose words would
  /// touch each other there. Beside a number or in a sentence nobody can read a letter.
  String columnWeekday(DateTime time) => language == FbLanguage.ar
      ? DateFormat.E(
          _locale,
        ).dateSymbols.NARROWWEEKDAYS[time.toLocal().weekday % 7]
      : shortWeekday(time);

  /// Today, yesterday, tomorrow, otherwise only "Saturday": for the days around now.
  String weekday(DateTime time) => sentence(
    _namedDay(time) ?? DateFormat.EEEE(_locale).format(time.toLocal()),
  );

  /// "yesterday 14:30", "Dec 12, 14:30", and only the clock for today.
  String moment(DateTime time) {
    if (_daysFromToday(time) == 0) return clock(time);
    return l10n.coreDayTime(
      day: _namedDay(time) ?? shortDate(time),
      time: clock(time),
    );
  }

  /// 1 = Monday, 7 = Sunday: how the calendar of this language starts.
  int get firstWeekday {
    final index = DateFormat.E(_locale).dateSymbols.FIRSTDAYOFWEEK;
    return index + 1;
  }

  // Passing time

  /// "just now", "5 min ago", "2 hr ago", "yesterday 14:30", "Dec 12, 14:30".
  String ago(DateTime time) {
    final passed = now.difference(time);
    if (passed.inMinutes < 1) return l10n.coreJustNow;
    if (passed.inMinutes < 60) return l10n.coreMinutesAgo(n: passed.inMinutes);
    if (passed.inHours < 12 || _daysFromToday(time) == 0) {
      return l10n.coreHoursAgo(n: passed.inHours);
    }
    return moment(time);
  }

  /// "in 5 min", "in 2 hr", "tomorrow 14:30".
  String until(DateTime time) {
    final left = time.difference(now);
    if (left.inMinutes < 1) return l10n.coreNow;
    if (left.inMinutes < 60) return l10n.coreInMinutes(n: left.inMinutes);
    if (left.inHours < 6) return l10n.coreInHours(n: left.inHours);
    return moment(time);
  }

  /// How long something has lasted: "for 2 hr", "since yesterday", "for 3 days".
  String since(DateTime time) {
    final passed = now.difference(time);
    if (passed.inMinutes < 1) return l10n.coreJustNow;
    if (passed.inMinutes < 60) {
      return l10n.coreSinceMinutes(n: passed.inMinutes);
    }
    final days = -_daysFromToday(time);
    // Right after midnight the evening is still a matter of hours.
    if (days < 1 || passed.inHours < 4) {
      return l10n.coreSinceHours(n: passed.inHours);
    }
    return days == 1 ? l10n.coreSinceYesterday : l10n.coreSinceDays(n: days);
  }

  /// "45 sec", "15 min", "2 hr 15 min", "3 days".
  String duration(Duration value) {
    final (d, h, m, s) = _parts(value);
    if (d > 0 && h == 0) return l10n.coreDays(n: d);
    final hours = d * 24 + h;
    if (hours == 0 && m == 0) return l10n.coreSeconds(n: s);
    if (hours == 0) return l10n.coreMinutes(n: m);
    if (m == 0) return l10n.coreHours(n: hours);
    return l10n.coreHoursMinutes(h: hours, m: m);
  }

  /// The same written out, for screen readers: "2 hours 15 minutes".
  String spokenDuration(Duration value) {
    final (d, h, m, s) = _parts(value);
    if (d > 0 && h == 0) return l10n.coreDays(n: d);
    final hours = d * 24 + h;
    if (hours == 0 && m == 0) return l10n.coreSpokenSeconds(n: s);
    if (hours == 0) return l10n.coreSpokenMinutes(n: m);
    if (m == 0) return l10n.coreSpokenHours(n: hours);
    return l10n.coreSpokenHoursMinutes(h: hours, m: m);
  }

  /// "2 hr 15 min left"
  String timeLeft(Duration value) =>
      l10n.coreTimeLeft(duration: duration(_atLeastZero(value)));

  /// "15 min late"
  String late(Duration value) =>
      l10n.coreTimeLate(duration: duration(_atLeastZero(value)));

  /// 4:05 or 1:04:05, for a running countdown. Rounds up, so that it ends at 0:00.
  String countdown(Duration value) {
    final seconds = (_atLeastZero(value).inMilliseconds / 1000).ceil();
    final h = seconds ~/ 3600;
    final m = seconds % 3600 ~/ 60;
    final s = (seconds % 60).toString().padLeft(2, '0');
    return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
  }

  /// How long a recording is in whole seconds, but never nothing. Everything that names it
  /// begins here, and the server does the same, so it is as long in the list as beside the
  /// waves and in a notification.
  static Duration recorded(Duration value) =>
      Duration(seconds: math.max(1, (value.inMilliseconds / 1000).round()));

  /// "0:18", for a recording. While it runs, [countdown] says how far it is.
  String recording(Duration value) => countdown(recorded(value));

  // Numbers

  /// "350 m", "1.2 km", "14 km"
  String distance(num metres) {
    if (metres < 1000) {
      final step = metres < 100 ? 5 : 10;
      final rounded = (metres / step).round() * step;
      if (rounded < 1000) return l10n.coreMetres(n: '$rounded');
    }
    final km = metres / 1000;
    return l10n.coreKilometres(
      n: number(km < 10 ? (km * 10).round() / 10 : km.round()),
    );
  }

  /// "%12" in Turkish, "12%" in English.
  String percent(num value) => l10n.corePercent(n: '${value.round()}');

  /// "Battery 12%, charging", for screen readers and full sentences.
  String battery(int percentage, {bool charging = false}) => charging
      ? l10n.coreBatteryCharging(level: percent(percentage))
      : l10n.coreBattery(level: percent(percentage));

  /// With the decimal and thousands signs of the language.
  String number(num value) {
    final format = NumberFormat.decimalPattern(
      language == FbLanguage.ar ? 'en' : _locale,
    );
    return format.format(value);
  }

  /// Between the parts of a sentence or a list that is put together: Arabic has its own.
  String get comma => language.isRtl ? '، ' : ', ';

  // People

  /// "Ayşe, Mehmet and Can", "Ayşe, Mehmet and 3 more".
  String names(List<String> people, {int max = 3}) {
    if (people.isEmpty) return '';
    // Two Latin names side by side would swap in an Arabic sentence.
    final names = [for (final name in people) isolate(name)];
    if (names.length == 1) return names.single;
    if (names.length > max) {
      return l10n.coreAndOthers(
        names: names.take(max - 1).join(comma),
        n: names.length - (max - 1),
      );
    }
    final first = names.take(names.length - 1).join(comma);
    final all = l10n.coreTwoNames(a: first, b: names.last);
    return language == FbLanguage.es && _soundI.hasMatch(people.last)
        ? all.replaceFirst(' y ', ' e ', first.length)
        : all;
  }

  /// Spanish says "e" instead of "y" before this sound: "Ana e Isabel", but "agua y
  /// hielo". The server does the same.
  static final _soundI = RegExp(
    r'^[^\p{L}\p{N}]*h?[iíİ](?![aeoáéó])',
    caseSensitive: false,
    unicode: true,
  );

  /// Something in the other writing direction keeps its own order and does not disturb
  /// the rest: a Latin name in Arabic, an Arabic one in English.
  ///
  /// Whatever is dialled, typed or read out to somebody goes through here as well: phone
  /// numbers, codes, addresses, coordinates and the blood group. Without it "A Rh+"
  /// turns into "+A Rh" in Arabic.
  String isolate(String text) =>
      Bidi.hasAnyRtl(text) == language.isRtl ? text : '\u2068$text\u2069';

  /// A telephone number for the eye. It is one word, because nobody dials half of it.
  String phone(PhoneNumber number) =>
      isolate('$number'.replaceAll(' ', '\u00a0'));

  /// An e-mail address keeps its direction in Arabic and may wrap after the "@", but
  /// nowhere else.
  String address(String email) => isolate(email.replaceFirst('@', '@\u200b'));

  /// [isolate] for a text with a line or a place of its own. The shared widgets do this
  /// by themselves. A range ("09:00–22:00") runs from right to left like the language.
  String standing(String text) =>
      text.isEmpty || text.contains('\u2013') ? text : isolate(text);

  // Helpers

  /// Now, from `package:clock`, so that tests and pictures can stop the time.
  DateTime get now => time_source.clock.now().toLocal();

  String? _namedDay(DateTime time) => switch (_daysFromToday(time)) {
    0 => l10n.coreToday,
    -1 => l10n.coreYesterday,
    1 => l10n.coreTomorrow,
    _ => null,
  };

  /// Around New Year nobody says the year of next week.
  bool _needsNoYear(DateTime time) =>
      time.toLocal().year == now.year || _daysFromToday(time).abs() <= 180;

  int _daysFromToday(DateTime time) {
    final a = time.toLocal();
    final b = now;
    return DateTime.utc(
      a.year,
      a.month,
      a.day,
    ).difference(DateTime.utc(b.year, b.month, b.day)).inDays;
  }

  static Duration _atLeastZero(Duration value) =>
      value.isNegative ? Duration.zero : value;

  /// Days, hours, minutes and seconds, rounded the way people say them.
  static (int, int, int, int) _parts(Duration value) {
    var seconds = _atLeastZero(value).inSeconds;
    if (seconds >= 60) seconds = (seconds / 60).round() * 60;
    return (
      seconds ~/ 86400,
      seconds % 86400 ~/ 3600,
      seconds % 3600 ~/ 60,
      seconds % 60,
    );
  }
}
