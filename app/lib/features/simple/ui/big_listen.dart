import 'dart:async';

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// While the phone listens, and until what was said is sent or thrown away.
class BigListen extends ConsumerWidget {
  const BigListen(this.talkId, {required this.onSend, super.key});

  final String talkId;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final now = ref.watch(recorderProvider(talkId));
    void discard() =>
        unawaited(ref.read(recorderProvider(talkId).notifier).discard());
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (_, _) => discard(),
      child: BigNotice(
        above: _Ear(level: now.isListening ? now.levels.lastOrNull ?? 0 : null),
        title: switch (now.stage) {
          RecorderStage.starting => l10n.simpleChatSoon,
          RecorderStage.ready => l10n.simpleChatRecorded,
          _ when now.hearsNothing => l10n.chatHearsNothing,
          _ => l10n.simpleChatListening,
        },
        line: now.isListening
            ? context.format.countdown(Duration(seconds: now.length.inSeconds))
            : context.format.recording(now.length),
        actions: [
          FbButton(
            l10n.chatSend,
            tall: true,
            onPressed: now.length < Recorder.shortest ? null : onSend,
          ),
          FbButton.outline(l10n.coreCancel, tall: true, onPressed: discard),
        ],
      ),
    );
  }
}

/// Grows with the voice, so that one sees that the phone hears. [level] is null when it
/// does not listen.
class _Ear extends StatelessWidget {
  const _Ear({required this.level});

  final int? level;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final level = this.level;
    final grown = level == null || context.reduceMotion ? 0.0 : level * 0.36;
    return SizedBox.square(
      dimension: 156,
      child: Center(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          width: 112 + grown,
          height: 112 + grown,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: level == null ? c.line : c.sun,
            shape: BoxShape.circle,
          ),
          child: Icon(
            FbIcons.microphone,
            size: 56,
            color: level == null ? c.ink : c.onSun,
          ),
        ),
      ),
    );
  }
}
