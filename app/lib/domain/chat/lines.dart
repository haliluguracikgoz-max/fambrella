import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat_providers.dart';
import 'package:fambrella/domain/chat/unsent.dart';
import 'package:flutter/foundation.dart';

/// One message on the screen, together with what stands around it.
@immutable
class Line {
  const Line({
    required this.id,
    required this.authorId,
    required this.isMine,
    required this.at,
    required this.isFirst,
    required this.isLast,
    this.sent,
    this.unsent,
    this.startsDay = false,
    this.newCount = 0,
    this.showsState = false,
  });

  final String id;
  final String authorId;
  final bool isMine;
  final DateTime at;

  /// Either of the two.
  final ChatMessage? sent;
  final UnsentMessage? unsent;

  /// The name of the day stands above it.
  final bool startsDay;

  /// "3 new messages" stands above it. Zero: nothing.
  final int newCount;

  /// The first and the last of what one person wrote in a row. Name, time and state
  /// stand there once.
  final bool isFirst;
  final bool isLast;

  /// Whether it was read, or why it is still here. Only below the last message of one's
  /// own that has gone, the last one of all, and everything that was not taken.
  final bool showsState;

  bool get isDeleted => sent?.isDeleted ?? false;
  String? get body => sent?.body ?? unsent?.body;
  VoiceNote? get voice => sent?.voice ?? unsent?.voice;
}

/// What somebody writes within this time belongs together.
const _together = Duration(minutes: 5);

/// Everything in a conversation, oldest first. What only this phone has comes last,
/// because nobody else has it yet. [firstNew] is the first of [newCount] messages that
/// had not been read when the conversation was opened.
List<Line> linesOf({
  required String myId,
  required List<ChatMessage> messages,
  List<UnsentMessage> unsent = const [],
  String? firstNew,
  int newCount = 0,
}) {
  final known = {for (final message in messages) message.id};
  final waiting = unsent.where((message) => !known.contains(message.id));
  final all = <({String id, String by, DateTime at, Object message})>[
    for (final message in messages)
      (id: message.id, by: message.fromId, at: message.at, message: message),
    for (final message in waiting)
      (id: message.id, by: myId, at: message.writtenAt, message: message),
  ];

  final newFrom = all.indexWhere((one) => one.id == firstNew);
  final lastMine = all.lastIndexWhere((one) => one.by == myId);
  final lastSent = all.lastIndexWhere((one) {
    final message = one.message;
    return one.by == myId && message is ChatMessage && !message.isDeleted;
  });

  bool isRefused(int i) {
    final message = all[i].message;
    return message is UnsentMessage && message.isRefused;
  }

  bool startsDay(int i) =>
      i == 0 || !_sameDay(all[i - 1].at.toLocal(), all[i].at.toLocal());

  /// Whether the message at [i] begins something new.
  bool begins(int i) {
    if (startsDay(i) || i == newFrom || isRefused(i - 1)) return true;
    final (before, now) = (all[i - 1], all[i]);
    return before.by != now.by || now.at.difference(before.at) >= _together;
  }

  return [
    for (final (i, one) in all.indexed)
      Line(
        id: one.id,
        authorId: one.by,
        isMine: one.by == myId,
        at: one.at,
        sent: one.message is ChatMessage ? one.message as ChatMessage : null,
        unsent: one.message is UnsentMessage
            ? one.message as UnsentMessage
            : null,
        startsDay: startsDay(i),
        newCount: i == newFrom ? newCount : 0,
        isFirst: begins(i),
        isLast: i == all.length - 1 || isRefused(i) || begins(i + 1),
        showsState: i == lastMine || i == lastSent || isRefused(i),
      ),
  ];
}

bool _sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;

/// The messages that [myId] has not read, oldest first. Everything up to one's own last
/// words counts as read.
List<ChatMessage> unreadIn(List<ChatMessage> messages, {required String myId}) {
  final lastRead = messages.lastIndexWhere(
    (message) => message.fromId == myId || message.readBy.contains(myId),
  );
  return [
    for (final message in messages.skip(lastRead + 1))
      if (!message.isDeleted) message,
  ];
}

/// The message up to which [myId] has everything in front of them, or null when the server
/// knows that already. It may count as new what was read: after a silent SOS, or when one
/// has answered elsewhere. [unread] is what it counts.
ChatMessage? newestToRead(
  List<ChatMessage> messages, {
  required String myId,
  required int unread,
}) =>
    unreadIn(messages, myId: myId).lastOrNull ??
    (unread == 0
        ? null
        : messages.lastWhereOrNull(
            (message) => message.fromId != myId && !message.isDeleted,
          ));

/// How far a message of one's own has come.
enum Reach { sent, delivered, read }

/// In a private conversation it is read by the other one. In that of the family it has
/// arrived when everybody has it who was there when it was written.
({Reach reach, int readers, bool byAll}) reachOf(
  ChatMessage message, {
  required Iterable<({String id, DateTime? joinedAt})> others,
}) {
  final meant = [
    for (final person in others)
      if (!(person.joinedAt?.isAfter(message.at) ?? false)) person.id,
  ];
  final readers = meant.where(message.readBy.contains).length;
  final hasAll = meant.every(
    (id) => message.deliveredTo.contains(id) || message.readBy.contains(id),
  );
  return (
    reach: readers > 0
        ? Reach.read
        : hasAll && meant.isNotEmpty
        ? Reach.delivered
        : Reach.sent,
    readers: readers,
    byAll: readers == meant.length && readers > 1,
  );
}
