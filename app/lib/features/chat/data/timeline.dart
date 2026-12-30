import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/features/chat/data/message.dart';
import 'package:flutter/foundation.dart';

/// The messages of one conversation that this phone knows: everything from the first
/// of them to the newest, without a gap.
@immutable
class Timeline {
  const Timeline({this.messages = const [], this.before, this.newestPage});

  /// A page of the server, which begins with the newest message.
  factory Timeline.fromJson(Object? json) {
    final messages = readList(json, ChatMessage.fromJson).reversed.toList();
    final before = (json! as Json).strOrNull('nextBefore');
    return Timeline(
      messages: messages,
      before: before,
      newestPage: messages.isEmpty
          ? null
          : (since: messages.first.at, before: before),
    );
  }

  /// Oldest first.
  final List<ChatMessage> messages;

  /// Asks the server for what came before the first one. Null when that was the
  /// beginning.
  final String? before;

  /// Where the last answer of the server began.
  final ({DateTime since, String? before})? newestPage;

  bool get isComplete => before == null;

  /// For the phone, in the shape of the server: from the beginning of its last answer
  /// on. Older pages are quickly asked for again.
  Json toJson() {
    final from = newestPage;
    return {
      'items': [
        for (final message in messages.reversed)
          if (from == null || !message.at.isBefore(from.since))
            message.toJson(),
      ],
      'nextBefore': from == null ? before : from.before,
    };
  }

  ChatMessage? find(String id) {
    for (final message in messages.reversed) {
      if (message.id == id) return message;
    }
    return null;
  }

  /// With the newest page. When more was written in the meantime than fits on one, the
  /// older part is let go: a gap that nobody sees would be worse.
  Timeline withNewest(Timeline page) {
    final reachesUs =
        messages.isNotEmpty &&
        page.messages.isNotEmpty &&
        !messages.last.at.isBefore(page.messages.first.at);
    if (!reachesUs || page.isComplete) return page._marked(this);
    final first = page.messages.first.at;
    return Timeline(
      messages: [
        ...messages.where((message) => message.at.isBefore(first)),
        ...page._marked(this).messages,
      ],
      before: messages.first.at.isBefore(first) ? before : page.before,
      newestPage: page.newestPage,
    );
  }

  /// With the page that [before] asked for.
  Timeline withEarlier(Timeline page) {
    if (messages.isEmpty) return page;
    final first = messages.first.at;
    return Timeline(
      messages: [
        ...page.messages.where((message) => message.at.isBefore(first)),
        ...messages,
      ],
      before: page.before,
      newestPage: newestPage,
    );
  }

  /// With one message that is new or has changed.
  Timeline withMessage(ChatMessage message) {
    // It belongs to a page that is not here. Showing it would hide the gap.
    if (!isComplete &&
        messages.isNotEmpty &&
        message.at.isBefore(messages.first.at)) {
      return this;
    }
    final next = [...messages];
    final known = next.indexWhere((other) => other.id == message.id);
    if (known >= 0) {
      next[known] = _merge(message, next[known]);
    } else {
      var place = next.length;
      while (place > 0 && message.at.isBefore(next[place - 1].at)) {
        place--;
      }
      next.insert(place, message);
    }
    return _with(next);
  }

  /// This member has everything up to these moments. [joinedAt]: what was written
  /// before is not theirs.
  Timeline withMarks(
    String memberId, {
    DateTime? delivered,
    DateTime? read,
    DateTime? joinedAt,
  }) {
    bool covers(DateTime? mark, ChatMessage message) =>
        mark != null &&
        !message.at.isAfter(mark) &&
        message.fromId != memberId &&
        !message.isDeleted &&
        (joinedAt == null || !message.at.isBefore(joinedAt));
    return _with([
      for (final message in messages)
        message.copyWith(
          deliveredTo: covers(delivered, message)
              ? {...message.deliveredTo, memberId}
              : null,
          readBy: covers(read, message) ? {...message.readBy, memberId} : null,
        ),
    ]);
  }

  Timeline _with(List<ChatMessage> messages) =>
      Timeline(messages: messages, before: before, newestPage: newestPage);

  Timeline _marked(Timeline earlier) {
    final known = {for (final message in earlier.messages) message.id: message};
    return _with([
      for (final message in messages) _merge(message, known[message.id]),
    ]);
  }

  /// Marks only ever grow, and an answer can be older than what came live.
  static ChatMessage _merge(ChatMessage message, ChatMessage? known) {
    if (known == null || message.isDeleted) return message;
    if (known.isDeleted) return known;
    return message.copyWith(
      deliveredTo: {...known.deliveredTo, ...message.deliveredTo},
      readBy: {...known.readBy, ...message.readBy},
    );
  }
}
