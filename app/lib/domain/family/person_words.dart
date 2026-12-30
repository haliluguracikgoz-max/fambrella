import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/places/places.dart';
import 'package:fambrella/domain/sharing/locations.dart';
import 'package:flutter/material.dart';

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
    this.isSentence = false,
  });

  /// [places] are only needed for "Evden 1,2 km".
  factory PersonWords.of(
    Member member,
    FbFormat format, {
    Locations locations = const Locations(),
    List<Place> places = const [],
  }) {
    final l10n = format.l10n;
    final presence = member.presence;
    final location = locations[member.id];
    final level = presence?.battery?.percent;

    final name = format.isolate(member.name);

    PersonWords words(
      String what, {
      String? when,
      String? sentence,
      bool withBattery = true,
    }) => PersonWords._(
      title: sentence ?? member.name,
      what: what,
      when: when,
      isSentence: sentence != null,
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
        return words(l10n.coreProtectionOff, when: sinceSeen);
      case PresenceState.ok || PresenceState.lowBattery || null:
    }
    switch (locations.hidden[member.id]) {
      case HiddenReason.them:
        return words(l10n.coreLocationHidden, withBattery: false);
      case HiddenReason.me:
        return words(l10n.coreLocationHiddenByMe, withBattery: false);
      case HiddenReason.noData || null:
    }
    if (location?.approximate ?? false) return words(l10n.coreApproximate);

    final place = presence?.place;
    final silent = seen == null ? Duration.zero : format.now.difference(seen);
    if (place != null) {
      // Somebody who has been at school for hours is still there, until the phone has
      // said nothing for half an hour.
      if (silent >= const Duration(minutes: 30)) {
        return words(format.isolate(place.name), when: format.ago(seen!));
      }
      return words(
        format.isolate(place.name),
        when: format.since(place.since),
        sentence: _hasOwnName(place)
            ? null
            : switch (place.kind) {
                PlaceKind.home => l10n.corePersonHome(name: name),
                PlaceKind.school => l10n.corePersonSchool(name: name),
                PlaceKind.work => l10n.corePersonWork(name: name),
                PlaceKind.other => null,
              },
      );
    }
    if (location == null) return words(l10n.coreNoLocation);

    final age = format.now.difference(location.point.at);
    final ago = age >= const Duration(minutes: 5)
        ? format.ago(location.point.at)
        : null;
    if (ago == null && _moving.contains(location.point.motion)) {
      return words(
        l10n.coreMoving,
        sentence: l10n.corePersonMoving(name: name),
      );
    }
    final home = _nearestHome(places, location.at);
    return words(
      home == null
          ? l10n.coreOnTheMap
          : l10n.coreFromHome(
              distance: format.distance(home.at.distanceTo(location.at)),
            ),
      when: ago,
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
  final bool isSentence;

  /// For a list, where the name stands above it: "Okul, 5 saattir".
  String status(L10n l10n) =>
      when == null ? what : l10n.corePlaceSince(place: what, since: when!);

  /// For the line below [title], without what the title already says.
  String? _below(FbFormat format) => isSentence
      ? (when == null ? null : format.sentence(when!))
      : status(format.l10n);

  /// Everything for a screen reader, without the name.
  String spoken(L10n l10n) => [status(l10n), ?battery].join('. ');

  static const _moving = {'walking', 'vehicle'};

  /// The names in all languages, because the family may use the app in several.
  static final _standard = {
    for (final language in FbLanguage.values)
      ...switch (FbFormat(language).l10n) {
        final l => {l.corePlaceHome, l.corePlaceSchool, l.corePlaceWork},
      },
  };

  static bool _hasOwnName(PlaceVisit place) => !_standard.contains(place.name);

  static Place? _nearestHome(List<Place> places, GeoPoint from) {
    Place? nearest;
    for (final place in places) {
      if (place.kind != PlaceKind.home) continue;
      if (nearest == null ||
          place.at.distanceTo(from) < nearest.at.distanceTo(from)) {
        nearest = place;
      }
    }
    return nearest;
  }
}

/// The line below the title: "5 saattir · Pil %64". Wraps at the dot.
class PersonLine extends StatelessWidget {
  const PersonLine(this.words, {this.textAlign, super.key});

  final PersonWords words;
  final TextAlign? textAlign;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final below = words._below(context.format);
    final battery = words.battery?.replaceAll(' ', '\u00A0');
    return Text.rich(
      TextSpan(
        children: [
          if (below != null) TextSpan(text: below),
          if (below != null && battery != null) const TextSpan(text: ' · '),
          if (battery != null)
            TextSpan(
              text: battery,
              style: words.isBatteryLow ? TextStyle(color: c.warn) : null,
            ),
        ],
      ),
      textAlign: textAlign,
      style: context.type.body.tinted(c.inkSoft),
    );
  }
}
