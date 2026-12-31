import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat_providers.dart';
import 'package:fambrella/domain/chat/lines.dart';
import 'package:fambrella/domain/chat/recordings.dart';
import 'package:fambrella/domain/chat/unsent.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

/// Everything that changes a conversation. It goes through the outbox, so it works
/// without internet and is sent once.
final chatActionsProvider = Provider<ChatActions>(ChatActions.new);

class ChatActions {
  ChatActions(this._ref);

  final Ref _ref;

  Outbox get _outbox => _ref.read(outboxProvider);
  String get _family => _ref.read(familyPathProvider);

  /// Answers with the id of the message, as soon as the phone has kept it.
  Future<String> write(String to, String text, {bool quick = false}) =>
      _send(to, {
        'id': const Uuid().v4(),
        'kind': (quick ? MessageKind.quick : MessageKind.text).wire,
        'body': text,
      });

  /// Like [write].
  Future<String> speak(String to, Recording recording) => _send(
    to,
    {
      'id': recording.id,
      'kind': MessageKind.voice.wire,
      'voice': {'ms': recording.length.inMilliseconds, 'wave': recording.wave},
    },
    file: OutboxFile(
      path: recording.path,
      uploadTo: '$_family/media',
      into: 'voice.mediaId',
    ),
  );

  Future<String> _send(String to, Json body, {OutboxFile? file}) async {
    final above = _above(to);
    if (above != null) unawaited(read(above));
    final item = await _outbox.add(
      queue: queueOf(to),
      method: 'POST',
      path: '${conversationPath(_family, to)}/messages',
      body: body,
      file: file,
      lasts: UnsentMessage.lasts,
      asksWhenLate: true,
    );
    return item.id;
  }

  /// Whoever writes has read what stands above it. Only this phone knows what that was: a
  /// message may wait here for hours, and what the others wrote meanwhile is new.
  ChatMessage? _above(String to) {
    final timeline = timelineProvider(to);
    final myId = _ref.read(meProvider)?.id;
    if (myId == null || !_ref.exists(timeline)) return null;
    final conversation = _ref
        .read(conversationsProvider)
        .valueOrNull
        ?.value
        .firstWhereOrNull((one) => one.id == to);
    return newestToRead(
      _ref.read(timeline).valueOrNull?.value.messages ?? const [],
      myId: myId,
      unread: conversation?.unread ?? 0,
    );
  }

  Future<void> retry(UnsentMessage message) => _outbox.retry(message.id);

  Future<void> discard(UnsentMessage message) => _outbox.discard(message.id);

  /// For everybody. At once on this phone, on the others as soon as it is sent.
  Future<void> delete(ChatMessage message) async {
    final to = message.conversationId;
    _ref.read(timelineProvider(to).notifier).delete(message, clock.now());
    await _outbox.add(
      queue: queueOf(to),
      method: 'DELETE',
      path: '$_family/messages/${message.id}',
    );
  }

  /// Everything up to [message] was on the screen. Only the newest mark is worth
  /// sending, so there is never more than one waiting.
  Future<void> read(ChatMessage message) async {
    final to = message.conversationId;
    final myId = _ref.read(meProvider)?.id;
    if (myId == null) return;
    _ref.read(timelineProvider(to).notifier).read(myId, message.at);
    _ref.read(conversationsProvider.notifier).read(to);
    final queue = '${queueOf(to)}/read';
    for (final old in _outbox.items.where((item) => item.queue == queue)) {
      await _outbox.discard(old.id);
    }
    await _outbox.add(
      queue: queue,
      method: 'POST',
      path: '${conversationPath(_family, to)}/read',
      body: {'messageId': message.id},
    );
  }
}

/// Cleans up behind [ChatActions] for as long as somebody is signed in: a mark or a
/// deletion that the server refuses is nothing the person has to decide about.
final chatHousekeepingProvider = Provider<void>((ref) {
  final outbox = ref.watch(outboxProvider.notifier);
  final results = outbox.results.listen((result) {
    final item = result.item;
    final isMessage = item.body?['kind'] != null;
    if (result.sent || isMessage || !item.queue.startsWith('chat/')) return;
    outbox.discard(item.id);
  });
  ref.onDispose(results.cancel);
});
