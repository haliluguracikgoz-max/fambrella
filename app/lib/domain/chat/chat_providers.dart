import 'dart:async';

import 'package:fambrella/domain/chat/conversation.dart';
import 'package:fambrella/domain/chat/live_answer.dart';
import 'package:fambrella/domain/chat/message.dart';
import 'package:fambrella/domain/chat/timeline.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/domain/chat/conversation.dart';
export 'package:fambrella/domain/chat/message.dart';
export 'package:fambrella/domain/chat/timeline.dart';

String conversationPath(String familyPath, String id) =>
    '$familyPath/conversations/$id';

/// Every message that is new or has changed: from the others over the live connection,
/// from this phone with the answer of the server, just before it leaves the outbox.
void _onMessage(Ref ref, void Function(ChatMessage message) tell) {
  final live = ref.watch(liveProvider).events.listen((event) {
    if (event.type != 'chat.message') return;
    tell(event.data.object('message', ChatMessage.fromJson));
  });
  final sent = ref.watch(outboxProvider.notifier).results.listen((result) {
    if (!result.item.queue.startsWith('chat/')) return;
    if (result.answer case final Json json) tell(ChatMessage.fromJson(json));
  });
  ref
    ..onDispose(live.cancel)
    ..onDispose(sent.cancel);
}

/// All conversations: the one of the family first, then the private ones, newest on
/// top.
final conversationsProvider =
    AsyncNotifierProvider.autoDispose<
      ConversationsNotifier,
      Cached<List<Conversation>>
    >(ConversationsNotifier.new);

class ConversationsNotifier
    extends AutoDisposeAsyncNotifier<Cached<List<Conversation>>> {
  late LiveAnswer<List<Conversation>> _answer;
  String? _shown;

  @override
  Future<Cached<List<Conversation>>> build() {
    _answer = LiveAnswer(
      ref,
      path: '${ref.watch(familyPathProvider)}/conversations',
      decode: (json) => readList(json, Conversation.fromJson),
      encode: (list) => listToJson([for (final one in list) one.toJson()]),
      merge: (_, answer) => answer,
      show: (next) => state = next,
    );
    if (_shown != null && _shown != _answer.path)
      state = const StartsEmpty<Cached<List<Conversation>>>();
    _shown = _answer.path;
    final events = ref.watch(liveProvider).events.listen((event) {
      switch (event.type) {
        case 'chat.status':
          _marked(event.data);
        // Somebody came, left or has another name.
        case 'member.changed' || 'family.changed':
          _answer.refreshSoon();
      }
    });
    // Perhaps nobody can write there any more, or this person cannot write at all.
    final refused = ref.watch(outboxProvider.notifier).results.listen((result) {
      if (!result.sent && result.item.queue.startsWith('chat/')) {
        _answer.refreshSoon();
      }
    });
    ref
      ..onDispose(events.cancel)
      ..onDispose(refused.cancel);
    _onMessage(ref, _arrived);
    return _answer.load();
  }

  Future<void> refresh() => _answer.refresh();

  /// Everything in it has been read on this phone.
  void read(String id) => _change(id, (one) => one.copyWith(unread: 0));

  /// Shows the change at once and takes it back when the server refuses it. [one] may be
  /// a conversation in which nobody has written yet.
  Future<void> set(Conversation one, {bool? muted, bool? blocked}) async {
    final isNew = _find(one.id) == null;
    if (isNew) _answer.apply((list) => [...list, one]);
    _change(
      one.id,
      (one) => one.copyWith(
        muted: muted,
        blocked: blocked,
        writable: blocked == true ? false : null,
        unread: blocked == true ? 0 : null,
      ),
    );
    try {
      await ref.read(apiProvider).patch(
        conversationPath(ref.read(familyPathProvider), one.id),
        {'muted': ?muted, 'blocked': ?blocked},
      );
    } on Object {
      if (isNew) {
        _answer.apply((list) => [...list.where((other) => other.id != one.id)]);
      } else {
        _change(one.id, (_) => one);
      }
      rethrow;
    }
    // Whether one may write again is up to both of them.
    await refresh();
  }

  Conversation? _find(String id) {
    for (final one in _answer.value ?? const <Conversation>[]) {
      if (one.id == id) return one;
    }
    return null;
  }

  void _change(String id, Conversation Function(Conversation one) next) =>
      _answer.apply(
        (list) => [for (final one in list) one.id == id ? next(one) : one],
      );

  void _arrived(ChatMessage message) {
    // The first message of a private conversation, or a deleted one, which changes the
    // number of those that are not read.
    if (_find(message.conversationId) == null || message.isDeleted) {
      return _answer.refreshSoon();
    }
    final myId = ref.read(meProvider)?.id;
    final isNew = message.fromId != myId && !message.readBy.contains(myId);
    _answer.apply((list) {
      final next = [
        for (final one in list)
          if (one.id == message.conversationId &&
              (one.last?.at.isBefore(message.at) ?? true))
            one.copyWith(
              last: message,
              unread: isNew && !one.blocked ? one.unread + 1 : null,
            )
          else
            one,
      ];
      return [
        ...next.where((one) => one.isFamily),
        ...next.where((one) => !one.isFamily).toList()..sort(_newestFirst),
      ];
    });
  }

  static int _newestFirst(Conversation a, Conversation b) =>
      switch ((a.last, b.last)) {
        (final a?, final b?) => b.at.compareTo(a.at),
        (null, _?) => 1,
        (_?, null) => -1,
        _ => 0,
      };

  /// Read on another phone of the same person.
  void _marked(Json data) {
    if (data.str('memberId') != ref.read(meProvider)?.id) return;
    final id = data.str('conversationId');
    final upTo = data.timeOrNull('readUpTo');
    final one = _find(id);
    if (one == null || one.unread == 0 || upTo == null) return;
    if (one.last?.at.isAfter(upTo) ?? false) {
      _answer.refreshSoon();
    } else {
      read(id);
    }
  }
}

/// The messages of a conversation. Pages before the newest one come with
/// [TimelineNotifier.loadEarlier].
final timelineProvider = AsyncNotifierProvider.autoDispose
    .family<TimelineNotifier, Cached<Timeline>, String>(TimelineNotifier.new);

class TimelineNotifier
    extends AutoDisposeFamilyAsyncNotifier<Cached<Timeline>, String> {
  late LiveAnswer<Timeline> _answer;
  String? _shown;
  Future<bool>? _loading;

  @override
  Future<Cached<Timeline>> build(String arg) {
    final path = conversationPath(ref.watch(familyPathProvider), arg);
    _answer = LiveAnswer(
      ref,
      path: '$path/messages',
      decode: Timeline.fromJson,
      encode: (timeline) => timeline.toJson(),
      merge: (known, page) => known == null ? page : known.withNewest(page),
      show: (next) => state = next,
    );
    if (_shown != null && _shown != _answer.path)
      state = const StartsEmpty<Cached<Timeline>>();
    _shown = _answer.path;
    final events = ref.watch(liveProvider).events.listen((event) {
      switch (event.type) {
        case 'chat.status':
          _marked(event.data);
        // Whoever deletes their account takes their words along.
        case 'family.changed':
          _answer.refreshSoon();
      }
    });
    ref.onDispose(events.cancel);
    _onMessage(ref, _arrived);
    listenSelf((_, next) => _settle(next.valueOrNull?.value));
    return _answer.load();
  }

  Future<void> refresh() => _answer.refresh();

  /// A message whose answer got lost has arrived after all, whatever this phone thought
  /// of it when it was too late to try again.
  void _settle(Timeline? timeline) {
    if (timeline == null) return;
    final outbox = ref.read(outboxProvider);
    final failed = outbox.items.where((item) => !item.isWaiting).toList();
    for (final item in failed) {
      final hasArrived = timeline.messages.any((one) => one.id == item.id);
      if (hasArrived) unawaited(outbox.discard(item.id));
    }
  }

  void _arrived(ChatMessage message) {
    if (message.conversationId != arg) return;
    _answer.apply((timeline) => timeline.withMessage(message));
  }

  /// Shows it as deleted before the server knows.
  void delete(ChatMessage message, DateTime when) =>
      _arrived(message.deleted(when));

  /// [memberId] has read everything up to this moment.
  void read(String memberId, DateTime upTo) =>
      _answer.apply((timeline) => timeline.withMarks(memberId, read: upTo));

  /// One page more. False when it did not work.
  Future<bool> loadEarlier() => _loading ??= _loadEarlier().whenComplete(() {
    _loading = null;
  });

  Future<bool> _loadEarlier() async {
    final before = _answer.value?.before;
    if (before == null) return true;
    try {
      final page = Timeline.fromJson(
        await ref
            .read(apiProvider)
            .get(_answer.path, query: {'before': before}),
      );
      _answer.apply(
        (timeline) =>
            timeline.before == before ? timeline.withEarlier(page) : timeline,
      );
      return true;
    } on ApiError {
      return false;
    }
  }

  void _marked(Json data) {
    if (data.str('conversationId') != arg) return;
    final memberId = data.str('memberId');
    final joinedAt = ref.read(memberProvider(memberId))?.joinedAt;
    _answer.apply(
      (timeline) => timeline.withMarks(
        memberId,
        delivered: data.timeOrNull('deliveredUpTo'),
        read: data.timeOrNull('readUpTo'),
        joinedAt: joinedAt,
      ),
    );
  }
}

/// How many messages wait to be read. Muted conversations wait quietly.
final unreadProvider = Provider.autoDispose<int>((ref) {
  if (ref.watch(activeFamilyProvider) == null) return 0;
  final list = ref.watch(conversationsProvider).valueOrNull?.value;
  return [
    for (final one in list ?? const <Conversation>[])
      if (!one.muted) one.unread,
  ].fold(0, (sum, unread) => sum + unread);
});
