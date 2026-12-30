import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/foundation.dart';

enum ShareMode { precise, approximate, off }

/// How much somebody shows to one other person.
@immutable
class Share {
  const Share({
    required this.mode,
    this.isChosen = true,
    this.temporary,
    this.until,
  });

  factory Share.fromJson(Json json) {
    final temp = json.objectOrNull('temp', (temp) => temp);
    return Share(
      mode: json.choice('mode', ShareMode.values, or: ShareMode.off),
      isChosen: json.flag('chosen', or: true),
      temporary: temp?.choice('mode', ShareMode.values, or: ShareMode.off),
      until: temp?.time('until'),
    );
  }

  final ShareMode mode;

  /// False as long as [mode] is only what one joined with, which nobody was told.
  final bool isChosen;

  /// Instead of [mode] until [until].
  final ShareMode? temporary;
  final DateTime? until;

  ShareMode get now =>
      temporary != null && until != null && until!.isAfter(clock.now())
      ? temporary!
      : mode;
}

/// Sharing between me and one other member. It only works when both share.
@immutable
class MemberShare {
  const MemberShare({
    required this.memberId,
    required this.mine,
    required this.theirs,
    required this.visible,
  });

  factory MemberShare.fromJson(Json json) => MemberShare(
    memberId: json.str('memberId'),
    mine: json.object('mine', Share.fromJson),
    theirs: json.object(
      'theirs',
      (theirs) => theirs.choice('mode', ShareMode.values, or: ShareMode.off),
    ),
    visible: json.flag('visible'),
  );

  /// With what I have just decided.
  MemberShare withMine(ShareMode mode) => MemberShare(
    memberId: memberId,
    mine: Share(mode: mode),
    theirs: theirs,
    visible: mode != ShareMode.off && theirs != ShareMode.off,
  );

  final String memberId;
  final Share mine;
  final ShareMode theirs;

  /// We see each other.
  final bool visible;
}

final sharesProvider = cachedRead<List<MemberShare>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/shares'),
  decode: (json) => readList(json, MemberShare.fromJson),
  refreshOn: const {'share.changed', 'member.changed'},
);
