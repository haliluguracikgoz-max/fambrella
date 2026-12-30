import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How long a decision counts.
@immutable
sealed class ShareSpan {
  const ShareSpan();

  /// The span that ends at [end], as it was chosen before.
  factory ShareSpan.until(DateTime? end, DateTime now) => switch (end) {
    null => const ForGood(),
    final end => switch (NamedEnd.of(end, now)) {
      final name? => UntilNamed(name),
      null => UntilTime(end),
    },
  };

  /// Null when it stays.
  DateTime? endAt(DateTime now);
}

final class ForGood extends ShareSpan {
  const ForGood();

  @override
  DateTime? endAt(DateTime now) => null;
}

/// Begins with the press on the button, not with the choice.
final class ForHours extends ShareSpan {
  const ForHours(this.hours);

  final int hours;

  @override
  DateTime endAt(DateTime now) => now.add(Duration(hours: hours));

  @override
  bool operator ==(Object other) => other is ForHours && other.hours == hours;

  @override
  int get hashCode => hours.hashCode;
}

final class UntilNamed extends ShareSpan {
  const UntilNamed(this.name);

  final NamedEnd name;

  @override
  DateTime endAt(DateTime now) => name.after(now);

  @override
  bool operator ==(Object other) => other is UntilNamed && other.name == name;

  @override
  int get hashCode => name.hashCode;
}

final class UntilTime extends ShareSpan {
  const UntilTime(this.time);

  final DateTime time;

  @override
  DateTime endAt(DateTime now) => time;

  @override
  bool operator ==(Object other) =>
      other is UntilTime && other.time.isAtSameMomentAs(time);

  @override
  int get hashCode => time.millisecondsSinceEpoch.hashCode;
}

extension ShareSpanWords on FbFormat {
  /// "Akşama kadar"
  String shareSpan(ShareSpan span) => switch (span) {
    ForGood() => l10n.sharingForGood,
    ForHours(:final hours) => l10n.sharingHours(n: hours),
    UntilNamed(name: NamedEnd.evening) => l10n.sharingEvening,
    UntilNamed(name: NamedEnd.morning) => l10n.sharingMorning,
    UntilTime(:final time) => l10n.sharingEndsAt(time: moment(time)),
  };

  /// What the button does: "1 saat kapat", "Konumunu herkese kapat".
  String shareDecision(
    ShareMode mode,
    ShareSpan span, {
    required bool isForAll,
  }) {
    final what = mode == ShareMode.off && isForAll ? 'offForAll' : mode.name;
    return switch (span) {
      ForGood() => l10n.sharingDo(mode: what),
      ForHours(:final hours) => l10n.sharingDoHours(mode: what, n: hours),
      UntilNamed(name: NamedEnd.evening) => l10n.sharingDoEvening(mode: what),
      UntilNamed(name: NamedEnd.morning) => l10n.sharingDoMorning(mode: what),
      UntilTime(:final time) => l10n.sharingDoUntil(
        mode: what,
        time: moment(time),
      ),
    };
  }
}
