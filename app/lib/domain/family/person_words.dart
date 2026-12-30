import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/history/history_day.dart';
import 'package:fambrella/domain/places/place_words.dart';
import 'package:fambrella/domain/places/places.dart';
import 'package:fambrella/domain/sharing/locations.dart';
import 'package:flutter/material.dart';

/// Where somebody is right now. For all but [elsewhere] there is a sentence.
enum PersonSpot { home, school, work, moving, elsewhere }

/// Where somebody is and since when, in the words of `docs/SCREENS.md`, "the two lines
/// about a person". A name never meets a suffix: there is a sentence for home, school,
/// work and on the way, for everything else the name stands alone.
///
/// It changes with time: make it inside an `FbLiveBuilder`.
@immutable
class PersonWords {
  const PersonWords._({
    required this.title,
    required this.what,
    this.when,
    this.battery,
    this.isBatteryLow = false,
    this.spot,
    this.fromHome,
  });

  /// [places] are only needed for "Evden 1,2 km". [today] knows since when somebody is on
  /// the way or somewhere without a name; it is worth asking for only one person.
  factory PersonWords.of(
    Member member,
    FbFormat format, {
    Locations locations = const Locations(),
    List<Place> places = const [],
    HistoryDay? today,
  }) {
    final l10n = format.l10n;
    final presence = member.presence;
    final level = presence?.battery?.percent;
    final name = format.isolate(member.name);

    PersonWords words(
      String what, {
      String? when,
      PersonSpot? spot,
      String? fromHome,
      bool withBattery = true,
    }) => PersonWords._(
      title: switch (spot) {
        PersonSpot.home => l10n.corePersonHome(name: name),
        PersonSpot.school => l10n.corePersonSchool(name: name),
        PersonSpot.work => l10n.corePersonWork(name: name),
        PersonSpot.moving => l10n.corePersonMoving(name: name),
        PersonSpot.elsewhere || null => member.name,
      },
      what: what,
      when: when,
      spot: spot,
      fromHome: fromHome,
      battery: withBattery && level != null ? format.battery(level) : null,
      isBatteryLow: level != null && level <= 15,
    );

    if (!member.isActive) return words(l10n.coreInvited);
    final seen = presence?.lastSeenAt;
    final sinceSeen = seen == null ? null : format.since(seen);
    switch (presence?.state) {
      case PresenceState.sos:
        return words(l10n.coreEmergency);
      case PresenceState.off:
        return words(l10n.corePhoneOff, when: sinceSeen);
      case PresenceState.unreachable:
        return words(l10n.coreUnreachable, when: sinceSeen);
      case PresenceState.paused:
        return words(
          presence!.isOff ? l10n.coreAppOff : l10n.coreProtectionOff,
          when: sinceSeen,
          withBattery: false,
        );
      case PresenceState.ok || PresenceState.lowBattery || null:
    }
    switch (locations.hidden[member.id]) {
      case HiddenReason.them:
        return words(l10n.coreLocationHidden, withBattery: false);
      case HiddenReason.me:
        return words(l10n.coreLocationHiddenByMe, withBattery: false);
      case HiddenReason.noData || null:
    }
    final location = locations[member.id];
    if (location?.approximate ?? false) return words(l10n.coreApproximate);

    bool isOld(DateTime heard, Duration after) =>
        format.now.difference(heard) >= after;

    final place = presence?.place;
    if (place != null) {
      final where = format.place(place.name, place.kind);
      return seen != null && isOld(seen, _staying)
          ? words(where, when: format.ago(seen))
          : words(where, when: format.since(place.since), spot: _spot(place));
    }
    if (location == null) return words(l10n.coreNoLocation);

    final point = location.point;
    final isMoving = const {'walking', 'vehicle'}.contains(point.motion);
    // A phone that lies still has nothing new to say about where it is.
    final heard = isMoving || seen == null || seen.isBefore(point.at)
        ? point.at
        : seen;
    final fromHome = format.fromHome(location.at, places);
    if (isOld(heard, isMoving ? _moving : _staying)) {
      return words(fromHome ?? l10n.coreOnTheMap, when: format.ago(heard));
    }
    if (isMoving) {
      final since = today?.onTheWaySince;
      return words(
        l10n.coreMoving,
        when: since == null ? null : format.since(since),
        spot: PersonSpot.moving,
        fromHome: fromHome,
      );
    }
    final part = today?.latest;
    final isStillThere = part is Stay && part.at.distanceTo(location.at) < 150;
    return words(
      fromHome ?? l10n.coreOnTheMap,
      when: !isStillThere
          ? null
          // Its beginning is cut off at midnight.
          : today!.beganBefore(part)
          ? l10n.coreSinceYesterday
          : format.since(part.from),
      spot: PersonSpot.elsewhere,
    );
  }

  /// "Zeynep okulda", or only the name.
  final String title;

  /// "Okul", "Evden 1,2 km", "Telefon kapalı".
  final String what;

  /// "5 saattir", "45 dk önce".
  final String? when;

  /// "Pil %64"
  final String? battery;
  final bool isBatteryLow;

  /// Null when nobody knows where this person is now, or when something else matters
  /// more.
  final PersonSpot? spot;

  /// "Evden 3,2 km", while somebody is on the way.
  final String? fromHome;

  /// Whoever has been somewhere for hours is still there, until the phone has said
  /// nothing for this long.
  static const _staying = Duration(minutes: 30);

  /// The same for somebody on the way.
  static const _moving = Duration(minutes: 5);

  /// [title] says it already.
  bool get isSentence => spot != null && spot != PersonSpot.elsewhere;

  /// For a list, where the name stands above it: "Okul, 5 saattir".
  String status(L10n l10n) =>
      when == null ? what : l10n.corePlaceSince(place: what, since: when!);

  /// For the line below [title], without what the title already says.
  String? below(FbFormat format) => isSentence
      ? (when == null ? fromHome : format.sentence(when!))
      : status(format.l10n);

  /// Everything for a screen reader, without the name.
  String spoken(L10n l10n) => [status(l10n), ?battery].join('. ');

  static PersonSpot _spot(PlaceVisit place) => switch (place.kind) {
    PlaceKind.home when isOurWord(place.name) => PersonSpot.home,
    PlaceKind.school when isOurWord(place.name) => PersonSpot.school,
    PlaceKind.work when isOurWord(place.name) => PersonSpot.work,
    _ => PersonSpot.elsewhere,
  };
}

/// The line below the title: "5 saattir · Pil %64". Wraps at the dot.
class PersonLine extends StatelessWidget {
  const PersonLine(
    this.words, {
    this.where,
    this.end,
    this.textAlign,
    super.key,
  }) : isSmall = false;

  /// In a list: smaller, and with the battery only when it is low.
  const PersonLine.small(this.words, {super.key})
    : where = null,
      end = null,
      textAlign = null,
      isSmall = true;

  final PersonWords words;

  /// Instead of where the person is: "Bu dairenin içinde".
  final String? where;

  /// Instead of the battery: "Seni 4 kişi görüyor".
  final String? end;
  final TextAlign? textAlign;
  final bool isSmall;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final below = where ?? words.below(context.format);
    final isWarning = end == null && words.isBatteryLow;
    final last = end ?? (isSmall && !isWarning ? null : words.battery);
    return Text.rich(
      TextSpan(
        children: [
          if (below != null) TextSpan(text: below),
          if (below != null && last != null) const TextSpan(text: ' · '),
          if (last != null)
            TextSpan(
              // "Pil %62" is one word, a sentence like [end] is not.
              text: end ?? last.replaceAll(' ', '\u00A0'),
              style: isWarning ? TextStyle(color: c.warn) : null,
            ),
        ],
      ),
      textAlign: textAlign,
      style: (isSmall ? t.caption.tabular : t.body).tinted(c.inkSoft),
    );
  }
}
