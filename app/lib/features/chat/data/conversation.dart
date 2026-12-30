import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/features/chat/data/message.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

/// The namespace of [directId], the same as on the server.
const _pairs = '5b0f6c0e-7d3a-4c1e-9a52-c8f1d6e4b793';

/// The id of the private conversation of two members. The server makes the same one, so
/// that somebody without internet can write to a person for the first time.
String directId(String one, String other) {
  final [a, b] = [one, other]..sort();
  return const Uuid().v5(_pairs, '$a:$b');
}

/// Somebody who has left the family and whose words are still here.
@immutable
class FormerMember {
  const FormerMember({
    required this.id,
    required this.name,
    required this.colorIndex,
  });

  factory FormerMember.fromJson(Json json) => FormerMember(
    id: json.str('id'),
    name: json.str('displayName'),
    colorIndex: json.integer('colorIndex'),
  );

  final String id;
  final String name;
  final int colorIndex;

  Json toJson() => {'id': id, 'displayName': name, 'colorIndex': colorIndex};
}

/// The one of the whole family, or a private one, as the person who uses this phone
/// has it.
@immutable
class Conversation {
  const Conversation({
    required this.id,
    required this.isFamily,
    this.memberIds = const [],
    this.former = const [],
    this.last,
    this.unread = 0,
    this.muted = false,
    this.blocked = false,
    this.writable = true,
    this.notice,
  });

  factory Conversation.fromJson(Json json) => Conversation(
    id: json.str('id'),
    isFamily: json.str('kind') == 'family',
    memberIds: json.strings('memberIds'),
    former: json.list('former', FormerMember.fromJson),
    last: json.objectOrNull('last', ChatMessage.fromJson),
    unread: json.integer('unread'),
    muted: json.flag('muted'),
    blocked: json.flag('blocked'),
    writable: json.flag('writable', or: true),
    notice: json.strOrNull('notice'),
  );

  final String id;
  final bool isFamily;
  final List<String> memberIds;
  final List<FormerMember> former;
  final ChatMessage? last;
  final int unread;

  /// Messages come without a sound.
  final bool muted;

  /// By the person who uses this phone. Nobody else is told.
  final bool blocked;

  /// False after one of the two has left or blocked the other, and for an account that
  /// we have limited.
  final bool writable;

  /// Why this person cannot write anywhere, in the words of the server.
  final String? notice;

  Conversation copyWith({
    ChatMessage? last,
    int? unread,
    bool? muted,
    bool? blocked,
    bool? writable,
  }) => Conversation(
    id: id,
    isFamily: isFamily,
    memberIds: memberIds,
    former: former,
    last: last ?? this.last,
    unread: unread ?? this.unread,
    muted: muted ?? this.muted,
    blocked: blocked ?? this.blocked,
    writable: writable ?? this.writable,
    notice: notice,
  );

  Json toJson() => {
    'id': id,
    'kind': isFamily ? 'family' : 'direct',
    'memberIds': memberIds,
    'former': [for (final person in former) person.toJson()],
    'last': last?.toJson(),
    'unread': unread,
    'muted': muted,
    'blocked': blocked,
    'writable': writable,
    'notice': notice,
  };
}
