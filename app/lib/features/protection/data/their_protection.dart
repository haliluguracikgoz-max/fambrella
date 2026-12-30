import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What the phone of somebody else has last said about itself.
@immutable
class TheirProtection {
  const TheirProtection({
    required this.isAppOff,
    required this.reportedAt,
    required this.settings,
    required this.isConnected,
    required this.lastSeenAt,
  });

  factory TheirProtection.fromJson(Json json) {
    final link = json.object('link', (link) => link);
    return TheirProtection(
      isAppOff: json.flag('off'),
      reportedAt: json.timeOrNull('reportedAt'),
      settings: json.object('guards', PhoneSettings.fromJson),
      isConnected: link.flag('connected'),
      lastSeenAt: link.timeOrNull('lastSeenAt'),
    );
  }

  /// Fambrella does nothing on this phone. For nobody else to know why.
  final bool isAppOff;

  /// Null when the phone has never said anything.
  final DateTime? reportedAt;
  final PhoneSettings settings;
  final bool isConnected;
  final DateTime? lastSeenAt;

  /// Nothing protects [member] right now, whoever switched it off.
  bool isOffFor(Member member) =>
      isAppOff || member.presence?.state == PresenceState.paused;

  /// What the phone allows as [member] has set it right now: in total silence not even an
  /// alarm rings.
  PhoneSettings settingsOf(Member member) =>
      member.presence?.ringer == Ringer.totalSilence
      ? settings.asMute()
      : settings;
}

/// Only the person and an admin may read it: `family.canSee(member, Private.safety)`.
final theirProtectionProvider = cachedReadBy<TheirProtection, String>(
  request: (ref, memberId) => ReadRequest(
    '${ref.watch(familyPathProvider)}/members/$memberId/protection',
  ),
  decode: (json) => TheirProtection.fromJson(json! as Json),
  refreshOn: const {'presence.changed'},
);
