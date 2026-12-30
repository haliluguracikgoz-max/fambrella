import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

enum MessageKind {
  text,

  /// One of the ready-made answers, sent with one tap.
  quick,
  voice,
}

/// A voice message, without its sound.
@immutable
class VoiceNote {
  const VoiceNote({required this.length, required this.wave, this.mediaId});

  factory VoiceNote.fromJson(Json json) => VoiceNote(
    mediaId: json.strOrNull('mediaId'),
    length: Duration(milliseconds: json.integer('ms')),
    wave: [
      for (final level in json['wave'] as List<dynamic>? ?? const <dynamic>[])
        (level as num).round().clamp(0, 100),
    ],
  );

  /// The file on the server. Null when it is not there yet, or not any more.
  final String? mediaId;
  final Duration length;

  /// How loud it was from beginning to end, from 0 to 100.
  final List<int> wave;

  Json toJson() => {
    'mediaId': mediaId,
    'ms': length.inMilliseconds,
    'wave': wave,
  };
}

/// What somebody wrote or said, as the server has it.
@immutable
class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.conversationId,
    required this.fromId,
    required this.kind,
    required this.at,
    this.body,
    this.voice,
    this.deletedAt,
    this.isRemoved = false,
    this.deliveredTo = const {},
    this.readBy = const {},
  });

  factory ChatMessage.fromJson(Json json) => ChatMessage(
    id: json.str('id'),
    conversationId: json.str('conversationId'),
    fromId: json.str('fromId'),
    kind: json.choice('kind', MessageKind.values, or: MessageKind.text),
    body: json.strOrNull('body'),
    voice: json.objectOrNull('voice', VoiceNote.fromJson),
    at: json.time('at'),
    deletedAt: json.timeOrNull('deletedAt'),
    isRemoved: json.flag('removed'),
    deliveredTo: json.strings('deliveredTo').toSet(),
    readBy: json.strings('readBy').toSet(),
  );

  final String id;
  final String conversationId;

  /// The member who wrote it, who may have left since.
  final String fromId;
  final MessageKind kind;
  final String? body;
  final VoiceNote? voice;

  /// The time of the server, so that the order is the same on every phone.
  final DateTime at;
  final DateTime? deletedAt;

  /// Not its author has deleted it: Fambrella has taken it away after a report.
  final bool isRemoved;

  /// Members who have it on their phone, without the author.
  final Set<String> deliveredTo;
  final Set<String> readBy;

  bool get isDeleted => deletedAt != null;

  ChatMessage copyWith({Set<String>? deliveredTo, Set<String>? readBy}) =>
      ChatMessage(
        id: id,
        conversationId: conversationId,
        fromId: fromId,
        kind: kind,
        at: at,
        body: body,
        voice: voice,
        deletedAt: deletedAt,
        isRemoved: isRemoved,
        deliveredTo: deliveredTo ?? this.deliveredTo,
        readBy: readBy ?? this.readBy,
      );

  /// How it is after its author has deleted it for everybody.
  ChatMessage deleted(DateTime when) => ChatMessage(
    id: id,
    conversationId: conversationId,
    fromId: fromId,
    kind: kind,
    at: at,
    deletedAt: when,
  );

  Json toJson() => {
    'id': id,
    'conversationId': conversationId,
    'fromId': fromId,
    'kind': kind.wire,
    'body': body,
    'voice': voice?.toJson(),
    'at': timeToJson(at),
    'deletedAt': switch (deletedAt) {
      final at? => timeToJson(at),
      _ => null,
    },
    'removed': isRemoved,
    'deliveredTo': [...deliveredTo],
    'readBy': [...readBy],
  };
}
