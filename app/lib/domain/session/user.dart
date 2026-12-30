import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/session/consent.dart';
import 'package:flutter/foundation.dart';

export 'package:fambrella/domain/session/consent.dart';

/// The person who is signed in on this phone.
@immutable
class User {
  const User({
    required this.id,
    required this.email,
    required this.lang,
    required this.timezone,
    this.displayName,
    this.phone,
    this.photoUrl,
    this.consents = const {},
  });

  factory User.fromJson(Json json) => User(
    id: json.str('id'),
    email: json.str('email'),
    lang: json.str('lang'),
    timezone: json.str('timezone'),
    displayName: json.strOrNull('displayName'),
    phone: json.strOrNull('phone'),
    photoUrl: json
        .objectOrNull('avatar', (avatar) => avatar)
        ?.strOrNull('photoUrl'),
    consents: {
      for (final kind in ConsentKind.values)
        kind: ?json
            .objectOrNull('consents', (consents) => consents)
            ?.objectOrNull(kind.wire, Consent.fromJson),
    },
  );

  final String id;
  final String email;
  final String lang;
  final String timezone;

  /// Null until the person has told us.
  final String? displayName;
  final String? phone;
  final String? photoUrl;

  /// What the person said yes to and has not taken back.
  final Map<ConsentKind, Consent> consents;

  bool agreesTo(ConsentKind kind) => consents.containsKey(kind);

  Json toJson() => {
    'id': id,
    'email': email,
    'lang': lang,
    'timezone': timezone,
    'displayName': displayName,
    'phone': phone,
    'avatar': {'photoUrl': photoUrl},
    'consents': {
      for (final MapEntry(key: kind, value: consent) in consents.entries)
        kind.wire: consent.toJson(),
    },
  };
}

/// One family the person belongs to.
@immutable
class Membership {
  const Membership({
    required this.familyId,
    required this.familyName,
    required this.memberId,
    required this.role,
  });

  factory Membership.fromJson(Json json) {
    final family = json.object('family', (family) => family);
    return Membership(
      familyId: family.str('id'),
      familyName: family.str('name'),
      memberId: json.str('memberId'),
      role: json.choice('role', Role.values, or: Role.adult),
    );
  }

  final String familyId;
  final String familyName;
  final String memberId;
  final Role role;

  Json toJson() => {
    'family': {'id': familyId, 'name': familyName},
    'memberId': memberId,
    'role': role.wire,
  };
}
