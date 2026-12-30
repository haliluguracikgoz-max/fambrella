import 'package:fambrella/domain/chat/chat_providers.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Messages of one conversation leave in the order they were written.
String queueOf(String conversationId) => 'chat/$conversationId';

/// A message that only this phone has.
@immutable
class UnsentMessage {
  const UnsentMessage({
    required this.id,
    required this.kind,
    required this.writtenAt,
    this.body,
    this.voice,
    this.isRefused = false,
    this.problem,
  });

  factory UnsentMessage.of(OutboxItem item) {
    final body = item.body!;
    final failed = item.failed;
    return UnsentMessage(
      id: item.id,
      kind: body.choice('kind', MessageKind.values, or: MessageKind.text),
      body: body.strOrNull('body'),
      voice: body.objectOrNull('voice', VoiceNote.fromJson),
      writtenAt: item.createdAt,
      isRefused: failed != null,
      // Without words of the server there is only the name of an error.
      problem: ApiErrorCode.values.any((code) => code.name == failed)
          ? null
          : failed,
    );
  }

  final String id;
  final MessageKind kind;
  final String? body;
  final VoiceNote? voice;
  final DateTime writtenAt;

  /// The server does not take it, or it is too late. It stays until the person decides.
  final bool isRefused;

  /// Why, in the words of the server.
  final String? problem;

  /// After this long it is not true any more ("Fetch me from the station"), so it does
  /// not go by itself.
  static const lasts = Duration(hours: 24);

  /// It needs the person now.
  bool isStuck(DateTime now) => isRefused || now.difference(writtenAt) >= lasts;
}

/// What waits in a conversation, oldest first.
final unsentProvider = Provider.autoDispose.family<List<UnsentMessage>, String>(
  (ref, conversationId) => [
    for (final item in ref.watch(waitingProvider(queueOf(conversationId))))
      if (item.body?['kind'] != null) UnsentMessage.of(item),
  ],
);
