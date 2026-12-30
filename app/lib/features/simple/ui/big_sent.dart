import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:fambrella/features/simple/data/big_talks.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

enum _Fate {
  sending,
  sent,

  /// Sent, but nobody it is for can see it: Fambrella is off on their phones.
  unseen,

  /// Waits for the internet.
  waiting,
  refused,
}

/// What became of the words one has just sent, and the way back for a wrong tap.
class BigSent extends ConsumerStatefulWidget {
  const BigSent(
    this.talkId, {
    required this.messageId,
    required this.onDone,
    this.isClosed = false,
    super.key,
  });

  final String talkId;

  /// Null until the phone has kept it.
  final String? messageId;
  final VoidCallback onDone;

  /// It came back because nobody can write there any more. Trying again would end the same
  /// way.
  final bool isClosed;

  @override
  ConsumerState<BigSent> createState() => _BigSentState();
}

class _BigSentState extends ConsumerState<BigSent> {
  /// Whoever puts the phone down finds the conversation later, not this page.
  static const _remembered = Duration(minutes: 1);

  late final Timer _over;
  _Fate _heard = _Fate.sending;

  @override
  void initState() {
    super.initState();
    _over = Timer(_remembered, widget.onDone);
  }

  @override
  void dispose() {
    _over.cancel();
    super.dispose();
  }

  void _tell(_Fate now) {
    if (now == _heard) return;
    _heard = now;
    final sound = switch (now) {
      _Fate.sent => BigSound.done,
      _Fate.unseen || _Fate.waiting => BigSound.noted,
      _ => null,
    };
    if (sound != null) {
      scheduleMicrotask(() => unawaited(ref.read(bigSoundProvider)(sound)));
    }
  }

  void _takeBack(UnsentMessage? unsent, ChatMessage? sent) {
    final actions = ref.read(chatActionsProvider);
    if (unsent != null) {
      unawaited(actions.discard(unsent));
    } else if (sent != null) {
      unawaited(actions.delete(sent));
    }
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final id = widget.messageId;
    final unsent = ref
        .watch(unsentProvider(widget.talkId))
        .firstWhereOrNull((message) => message.id == id);
    final timeline = ref.watch(timelineProvider(widget.talkId)).valueOrNull;
    final sent = id == null ? null : timeline?.value.find(id);
    final isOffline = ref.watch(networkProvider).valueOrNull == false;
    final talk = ref.watch(talkProvider(widget.talkId));
    final fate = id == null
        ? _Fate.sending
        : unsent == null
        ? (talk != null && nobodySees(talk) ? _Fate.unseen : _Fate.sent)
        : unsent.isRefused
        ? _Fate.refused
        : isOffline
        ? _Fate.waiting
        : _Fate.sending;
    _tell(fate);
    final isClosed = fate == _Fate.refused && widget.isClosed;

    final voice = unsent == null ? sent?.voice : unsent.voice;
    final body = unsent == null ? sent?.body : unsent.body;
    return BigNotice(
      above: switch (fate) {
        _Fate.sent => const BigTick(),
        _Fate.sending ||
        _Fate.unseen ||
        _Fate.waiting => const BigNoted(FbIcons.clock),
        _Fate.refused => const BigNoted(FbIcons.x),
      },
      title: switch (fate) {
        _Fate.sending => l10n.chatSending,
        _Fate.sent => l10n.chatSent,
        _Fate.unseen => l10n.simpleChatUnseen,
        _Fate.waiting => l10n.chatWaiting,
        _Fate.refused => l10n.chatFailed,
      },
      line: fate == _Fate.refused
          ? unsent?.problem
          : fate == _Fate.unseen && talk != null
          ? l10n.simpleChatSeenLater(
              who: talk.isFamily ? 'family' : 'one',
              name: context.format.isolate(talk.title),
            )
          : voice != null
          ? l10n.chatVoice(length: context.format.countdown(voice.length))
          : body == null
          ? null
          : context.format.isolate(body),
      actions: [
        if (isClosed)
          FbButton(
            l10n.simpleFine,
            tall: true,
            onPressed: () => _takeBack(unsent, sent),
          )
        else if (fate == _Fate.refused && unsent != null)
          FbButton(
            l10n.coreRetry,
            tall: true,
            onPressed: () =>
                unawaited(ref.read(chatActionsProvider).retry(unsent)),
          )
        else
          FbButton(l10n.simpleFine, tall: true, onPressed: widget.onDone),
        if (!isClosed)
          FbButton.outline(
            fate == _Fate.refused ? l10n.coreDelete : l10n.simpleMistake,
            tall: true,
            // What is on its way can neither be stopped nor deleted yet.
            onPressed: fate == _Fate.sending || (unsent ?? sent) == null
                ? null
                : () => _takeBack(unsent, sent),
          ),
      ],
    );
  }
}
