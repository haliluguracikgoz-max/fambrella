import 'dart:async';

import 'package:fambrella/modules/modules.dart';

/// Who is writing in a conversation right now, whoever began first in front.
final typingProvider = NotifierProvider.autoDispose
    .family<TypingNotifier, List<String>, String>(TypingNotifier.new);

class TypingNotifier extends AutoDisposeFamilyNotifier<List<String>, String> {
  /// A phone says it every few seconds while somebody writes. Without a word for this
  /// long they have stopped, or their connection has.
  static const _lasts = Duration(seconds: 7);

  /// How often this phone says it.
  static const every = Duration(seconds: 4);

  @override
  List<String> build(String arg) {
    final timers = <String, Timer>{};
    void stop(String memberId) {
      timers.remove(memberId)?.cancel();
      if (state.contains(memberId)) {
        state = [...state.where((id) => id != memberId)];
      }
    }

    final events = ref.watch(liveProvider).events.listen((event) {
      final data = event.data;
      if (event.type == 'chat.typing' && data['conversationId'] == arg) {
        final memberId = data.str('memberId');
        timers[memberId]?.cancel();
        timers[memberId] = Timer(_lasts, () => stop(memberId));
        if (!state.contains(memberId)) state = [...state, memberId];
      } else if (event.type == 'chat.message') {
        final message = data['message'];
        if (message is Json && message['conversationId'] == arg) {
          stop(message.str('fromId'));
        }
      }
    });
    ref
      ..onDispose(events.cancel)
      ..onDispose(() {
        for (final timer in timers.values) {
          timer.cancel();
        }
      });
    return const [];
  }
}
