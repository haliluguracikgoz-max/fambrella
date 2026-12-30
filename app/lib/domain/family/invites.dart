import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

/// A door into the family that opens once, within 48 hours.
@immutable
class Invite {
  const Invite({
    required this.id,
    required this.code,
    required this.url,
    required this.expiresAt,
    this.memberId,
  });

  factory Invite.fromJson(Json json) => Invite(
    id: json.str('id'),
    code: json.str('code'),
    url: json.str('url'),
    expiresAt: json.time('expiresAt'),
    memberId: json.strOrNull('memberId'),
  );

  final String id;
  final String code;
  final String url;
  final DateTime expiresAt;

  /// The place that is kept for somebody with a name.
  final String? memberId;

  bool get isOpen => left > Duration.zero;

  /// Zero when it is over.
  Duration get left {
    final left = expiresAt.difference(clock.now());
    return left.isNegative ? Duration.zero : left;
  }
}

extension InviteList on List<Invite> {
  /// Those without a name. No place in the family stands for them.
  List<Invite> get nameless => [
    for (final invite in this)
      if (invite.memberId == null && invite.isOpen) invite,
  ];
}

/// The invitations nobody has used yet. One that has run out is among them as long as a
/// place is kept for somebody. Only for those who may invite.
final invitesProvider = cachedRead<List<Invite>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/invites'),
  decode: (json) => readList(json, Invite.fromJson),
  refreshOn: const {'family.changed', 'member.changed'},
);
