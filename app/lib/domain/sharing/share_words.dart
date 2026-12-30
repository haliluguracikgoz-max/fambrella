import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/sharing/sending.dart';
import 'package:fambrella/domain/sharing/shares.dart';
import 'package:flutter/material.dart';

/// Ends that have a name, because people think in evenings and not in hours.
enum NamedEnd {
  evening(20),
  morning(8);

  const NamedEnd(this.hour);

  /// Local time.
  final int hour;

  /// The one worth offering at [now]. In the evening that is the next morning.
  static NamedEnd nextAt(DateTime now) =>
      now.hour >= 4 && now.hour < 18 ? evening : morning;

  /// The one that is meant by [end], if it is the next time.
  static NamedEnd? of(DateTime end, DateTime now) {
    for (final name in values) {
      if (name.after(now).isAtSameMomentAs(end)) return name;
    }
    return null;
  }

  DateTime after(DateTime now) =>
      nextTime(TimeOfDay(hour: hour, minute: 0), now);
}

/// The next moment at which the clock shows [time].
DateTime nextTime(TimeOfDay time, DateTime now) {
  DateTime on(int day) =>
      DateTime(now.year, now.month, day, time.hour, time.minute);
  final today = on(now.day);
  return today.isAfter(now) ? today : on(now.day + 1);
}

extension ShareWords on FbFormat {
  /// "Seni 4 kişi görüyor". With a [problem] on this phone it may be nobody right now.
  String seenBy(int people, {SendingProblem? problem}) =>
      people > 0 && (problem?.isSilent ?? false)
      ? l10n.sharingSeenNow
      : l10n.sharingSeen(n: people);

  /// "Tam konum", "Yaklaşık konum", "Yaklaşık, akşama kadar", "Kapalı, bitiş 17:40".
  String share(Share share) => upTo(share.ends, switch (share.now) {
    ShareMode.precise => l10n.sharingPrecise,
    ShareMode.approximate when share.ends != null => l10n.sharingApproximate,
    ShareMode.approximate => l10n.coreApproximate,
    ShareMode.off => l10n.sharingOff,
  });

  /// [what] with its end, if it has one: "Konumun ona kapalı, akşama kadar".
  String upTo(DateTime? end, String what) => switch (end) {
    null => what,
    final end => switch (NamedEnd.of(end, now)) {
      NamedEnd.evening => l10n.sharingUntilEvening(what: what),
      NamedEnd.morning => l10n.sharingUntilMorning(what: what),
      null => l10n.sharingUntil(what: what, time: moment(end)),
    },
  };
}
