import 'package:clock/clock.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// An open door into the family: once, for 48 hours.
@immutable
class Invite {
  const Invite({
    required this.id,
    required this.code,
    required this.url,
    required this.role,
    required this.expiresAt,
    this.memberId,
    this.isUsed = false,
  });

  factory Invite.fromJson(Json json) => Invite(
    id: json.str('id'),
    code: json.str('code'),
    url: json.str('url'),
    role: json.choice('role', Role.values, or: Role.adult),
    expiresAt: json.time('expiresAt'),
    memberId: json.strOrNull('memberId'),
    isUsed: json.timeOrNull('usedAt') != null,
  );

  final String id;
  final String code;
  final String url;
  final Role role;
  final DateTime expiresAt;

  /// The place that is kept free for somebody with a name.
  final String? memberId;
  final bool isUsed;

  /// Somebody can still come in with it.
  bool get isOpen => !isUsed && left > Duration.zero;

  /// Zero when it is over.
  Duration get left {
    final left = expiresAt.difference(clock.now());
    return left.isNegative ? Duration.zero : left;
  }
}

/// Everybody who is on their way. Only for those who may invite.
final invitesProvider = cachedRead<List<Invite>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/invites'),
  decode: (json) => readList(json, Invite.fromJson),
  refreshOn: const {'family.changed', 'member.changed'},
);
