import 'package:clock/clock.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/domain/places/place_kind.dart';
import 'package:flutter/foundation.dart';

export 'package:fambrella/domain/places/place_kind.dart';

enum Role {
  owner,
  admin,
  adult,
  elder,
  child,
  caregiver;

  /// May invite, remove and change roles.
  bool get managesFamily => this == owner || this == admin;
  bool get isAdult => managesFamily || this == adult;

  /// These roles give admins a say in the person's safety settings and contacts.
  bool get isLookedAfter => this == child || this == elder;
}

enum MemberStatus { active, invited }

enum PresenceState {
  ok,
  lowBattery,
  unreachable,
  off,

  /// The person has stopped the protection on their own phone. Nobody is alarmed.
  paused,
  sos,
}

enum Ringer {
  normal,
  vibrate,
  silent,

  /// Android's strictest mode: even alarms are mute, ours too.
  totalSilence,
}

@immutable
class BatteryLevel {
  const BatteryLevel(this.percent, {this.charging = false});

  factory BatteryLevel.fromJson(Json json) =>
      BatteryLevel(json.integer('pct'), charging: json.flag('charging'));

  final int percent;
  final bool charging;
}

/// The known place a person is at right now.
@immutable
class PlaceVisit {
  const PlaceVisit({
    required this.id,
    required this.name,
    required this.since,
    this.kind = PlaceKind.other,
  });

  factory PlaceVisit.fromJson(Json json) => PlaceVisit(
    id: json.str('id'),
    name: json.str('name'),
    kind: json.choice('kind', PlaceKind.values, or: PlaceKind.other),
    since: json.time('since'),
  );

  final String id;
  final String name;
  final PlaceKind kind;
  final DateTime since;
}

/// How somebody's phone is doing. Without a place when we may not see it exactly.
@immutable
class Presence {
  const Presence({
    required this.state,
    this.isOff = false,
    this.lastSeenAt,
    this.battery,
    this.ringer,
    this.place,
  });

  factory Presence.fromJson(Json json) => Presence(
    state: json.choice('state', PresenceState.values, or: PresenceState.ok),
    isOff: json.flag('off'),
    lastSeenAt: json.timeOrNull('lastSeenAt'),
    battery: json.objectOrNull('battery', BatteryLevel.fromJson),
    ringer: json['ringer'] == null
        ? null
        : json.choice('ringer', Ringer.values, or: Ringer.normal),
    place: json.objectOrNull('place', PlaceVisit.fromJson),
  );

  final PresenceState state;

  /// Fambrella is off on their phone, because nobody pays for it. Then [state] is
  /// `paused`, or `sos`, which still works.
  final bool isOff;
  final DateTime? lastSeenAt;
  final BatteryLevel? battery;
  final Ringer? ringer;
  final PlaceVisit? place;
}

/// One person of a family.
@immutable
class Member {
  const Member({
    required this.id,
    required this.name,
    required this.role,
    required this.colorIndex,
    this.userId,
    this.status = MemberStatus.active,
    this.relation,
    this.phone,
    this.photoUrl,
    this.simpleMode = false,
    this.closeContactIds = const [],
    this.alarmContactIds = const [],
    this.joinedAt,
    this.presence,
  });

  factory Member.fromJson(Json json) => Member(
    id: json.str('id'),
    userId: json.strOrNull('userId'),
    status: json.choice('status', MemberStatus.values, or: MemberStatus.active),
    name: json.str('displayName'),
    relation: json.strOrNull('relation'),
    role: json.choice('role', Role.values, or: Role.adult),
    colorIndex: json.integer('colorIndex'),
    phone: json.strOrNull('phone'),
    photoUrl: json
        .objectOrNull('avatar', (avatar) => avatar)
        ?.strOrNull('photoUrl'),
    simpleMode: json.flag('simpleMode'),
    closeContactIds: json.strings('closeContactIds'),
    // An answer that was kept from before has only the first list.
    alarmContactIds: json.strings(
      json['alarmContactIds'] == null ? 'closeContactIds' : 'alarmContactIds',
    ),
    joinedAt: json.timeOrNull('joinedAt'),
    presence: json.objectOrNull('presence', Presence.fromJson),
  );

  final String id;
  final String? userId;
  final MemberStatus status;

  /// The full name as shown in lists.
  final String name;

  /// "Anne", "Dede": free text, written by the family.
  final String? relation;
  final Role role;
  final int colorIndex;
  final String? phone;
  final String? photoUrl;
  final bool simpleMode;

  /// See `FamilyState.closeContactsOf`.
  final List<String> closeContactIds;

  /// See `FamilyState.alarmContactsOf`.
  final List<String> alarmContactIds;
  final DateTime? joinedAt;
  final Presence? presence;

  bool get isActive => status == MemberStatus.active;

  /// Nothing comes from this person and hardly anything reaches them. An emergency is
  /// shown as one all the same.
  bool get isAppOff =>
      presence != null &&
      presence!.isOff &&
      presence!.state != PresenceState.sos;

  /// Questions, timers and the first step of an alarm do not reach this person. Unlike
  /// [isAppOff] an SOS of their own does not hide it.
  bool get hearsNothing => presence?.isOff ?? false;

  String get firstName => name.trim().split(RegExp(r'\s+')).first;

  /// What the avatar shows.
  FbPersonState get avatarState => switch (presence?.state) {
    PresenceState.sos => FbPersonState.sos,
    PresenceState.off => FbPersonState.phoneOff,
    PresenceState.paused => FbPersonState.paused,
    PresenceState.unreachable => FbPersonState.noSignal,
    PresenceState.lowBattery => FbPersonState.lowBattery,
    PresenceState.ok || null => FbPersonState.ok,
  };

  /// The phone has told something about itself within the last half hour.
  bool get isHeardOf => switch (presence) {
    Presence(
      state: PresenceState.ok || PresenceState.lowBattery || PresenceState.sos,
      :final lastSeenAt?,
    ) =>
      clock.now().difference(lastSeenAt) < const Duration(minutes: 30),
    _ => false,
  };

  Member withPresence(Presence? presence) => Member(
    id: id,
    userId: userId,
    status: status,
    name: name,
    relation: relation,
    role: role,
    colorIndex: colorIndex,
    phone: phone,
    photoUrl: photoUrl,
    simpleMode: simpleMode,
    closeContactIds: closeContactIds,
    alarmContactIds: alarmContactIds,
    joinedAt: joinedAt,
    presence: presence,
  );
}
