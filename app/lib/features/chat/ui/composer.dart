import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/features/chat/data/chat_actions.dart';
import 'package:fambrella/features/chat/data/drafts.dart';
import 'package:fambrella/features/chat/data/message.dart';
import 'package:fambrella/features/chat/data/quick_replies.dart';
import 'package:fambrella/features/chat/data/recorder.dart';
import 'package:fambrella/features/chat/data/recordings.dart';
import 'package:fambrella/features/chat/data/typing.dart';
import 'package:fambrella/features/chat/ui/hold_to_talk.dart';
import 'package:fambrella/features/chat/ui/message_words.dart';
import 'package:fambrella/features/chat/ui/quick_replies_screen.dart';
import 'package:fambrella/features/chat/ui/voice_player.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Where one writes and talks. With nothing typed there are the quick replies above and
/// the microphone next to the field; with the first letter it becomes "send".
class Composer extends ConsumerStatefulWidget {
  const Composer({
    required this.conversationId,
    required this.talking,
    super.key,
  });

  final String conversationId;

  /// What the finger on the microphone does.
  final HoldToTalkState talking;

  @override
  ConsumerState<Composer> createState() => _ComposerState();
}

class _ComposerState extends ConsumerState<Composer> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  DateTime? _toldAt;
  bool _isEmpty = true;

  String get _id => widget.conversationId;

  @override
  void initState() {
    super.initState();
    // What was begun here earlier. After a restart it comes a moment later.
    ref.listenManual(draftProvider(_id), (_, draft) {
      if (_text.text.isEmpty) _text.text = draft;
    }, fireImmediately: true);
    _isEmpty = _text.text.trim().isEmpty;
    _text.addListener(_changed);
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _changed() {
    final isEmpty = _text.text.trim().isEmpty;
    if (isEmpty != _isEmpty) setState(() => _isEmpty = isEmpty);
  }

  /// Only when a person types, not when a draft comes back.
  void _typed(String text) {
    ref.read(draftProvider(_id).notifier).keep(text);
    if (text.trim().isEmpty) return;
    final now = clock.now();
    final told = _toldAt;
    if (told != null && now.difference(told) < TypingNotifier.every) return;
    _toldAt = now;
    ref.read(liveProvider).typing(_id);
  }

  Future<void> _send() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    _toldAt = null;
    ref.read(draftProvider(_id).notifier).keep('');
    _text.clear();
    await ref.read(chatActionsProvider).write(_id, text);
  }

  Future<void> _sendQuick(String reply) async {
    unawaited(HapticFeedback.selectionClick());
    await ref.read(chatActionsProvider).write(_id, reply, quick: true);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final (:isOpen, :recording, :stop) = ref.watch(
      recorderProvider(_id).select(
        (now) => (isOpen: now.isOpen, recording: now.recording, stop: now.stop),
      ),
    );
    final media = MediaQuery.of(context);
    // One line of text may be higher than the round button, which then stands in its
    // middle, and at the end of more than one.
    final line =
        media.textScaler.scale(context.type.body.fontSize!) *
        context.type.body.height!;
    final beside = math.max(0, (line + 28 - 52) / 2).toDouble();

    final row = Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: recording != null
                ? _Recorded(conversationId: _id, recording: recording)
                : ValueListenableBuilder(
                    valueListenable: _text,
                    builder: (context, value, child) => Directionality(
                      textDirection: directionOf(
                        value.text,
                        Directionality.of(context),
                      ),
                      child: child!,
                    ),
                    child: FbTextField(
                      controller: _text,
                      focusNode: _focus,
                      hint: l10n.chatHint,
                      spokenLabel: l10n.chatHint,
                      minLines: 1,
                      maxLines: 5,
                      keyboardType: TextInputType.multiline,
                      textInputAction: TextInputAction.newline,
                      inputFormatters: [
                        _Fits(
                          onTooLong: () => showFbToast(
                            context,
                            l10n.chatTooLong(n: _Fits.most),
                          ),
                        ),
                      ],
                      onChanged: _typed,
                    ),
                  ),
          ),
          const SizedBox(width: FbSpace.item),
          Padding(
            padding: EdgeInsets.only(bottom: beside),
            child: recording != null
                ? _RoundButton(
                    icon: FbIconsFill.paperPlaneTilt,
                    label: l10n.chatSend,
                    onPressed: widget.talking.send,
                  )
                : _isEmpty
                ? _Microphone(widget.talking)
                : _RoundButton(
                    icon: FbIconsFill.paperPlaneTilt,
                    label: l10n.chatSend,
                    onPressed: _send,
                  ),
          ),
        ],
      ),
    );

    final above = recording != null
        ? _AboveRecording(
            isCut: stop == RecorderStop.interruption,
            onDiscard: widget.talking.discard,
          )
        : _isEmpty
        ? _QuickReplies(onPressed: _sendQuick)
        : const SizedBox(width: double.infinity);

    return Padding(
      padding: EdgeInsets.only(
        bottom: media.padding.bottom + media.viewInsets.bottom,
      ),
      // It stays here while the phone listens: the finger is still on the microphone.
      child: IgnorePointer(
        ignoring: isOpen,
        child: ExcludeSemantics(
          excluding: isOpen,
          child: Opacity(
            opacity: isOpen ? 0 : 1,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AnimatedSize(
                  duration: context.reduceMotion
                      ? Duration.zero
                      : FbMotion.fast,
                  curve: FbMotion.ease,
                  alignment: Alignment.bottomCenter,
                  child: above,
                ),
                row,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 52, filled.
class _RoundButton extends StatelessWidget {
  const _RoundButton({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      label: label,
      child: FbTap(
        onTap: onPressed,
        color: c.action,
        pressedColor: c.onAction.withValues(alpha: 0.14),
        shape: const CircleBorder(),
        child: SizedBox.square(
          dimension: 52,
          child: Icon(icon, color: c.onAction),
        ),
      ),
    );
  }
}

/// Is held, not tapped. For whoever uses a screen reader a tap is enough.
class _Microphone extends StatefulWidget {
  const _Microphone(this.talking);

  final HoldToTalkState talking;

  @override
  State<_Microphone> createState() => _MicrophoneState();
}

class _MicrophoneState extends State<_Microphone> {
  /// The finger that holds it. A second one changes nothing.
  int? _finger;
  Offset _from = Offset.zero;

  void _down(PointerDownEvent touch) {
    if (_finger != null || touch.buttons != kPrimaryButton) return;
    _finger = touch.pointer;
    _from = touch.position;
    unawaited(widget.talking.press());
  }

  void _move(PointerMoveEvent touch) {
    if (touch.pointer == _finger) widget.talking.move(touch.position - _from);
  }

  void _up(PointerEvent touch, {required bool isCancelled}) {
    if (touch.pointer != _finger) return;
    _finger = null;
    unawaited(widget.talking.release(isCancelled: isCancelled));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    return Semantics(
      button: true,
      label: l10n.chatRecord,
      onTap: widget.talking.beginHandsFree,
      child: Listener(
        behavior: HitTestBehavior.opaque,
        onPointerDown: _down,
        onPointerMove: _move,
        onPointerUp: (touch) => _up(touch, isCancelled: false),
        onPointerCancel: (touch) => _up(touch, isCancelled: true),
        child: DecoratedBox(
          decoration: BoxDecoration(color: c.action, shape: BoxShape.circle),
          child: SizedBox.square(
            dimension: 52,
            child: Icon(FbIcons.microphone, color: c.onAction),
          ),
        ),
      ),
    );
  }
}

/// Answers that go with one tap, in a row that runs off the edge of the screen.
class _QuickReplies extends ConsumerWidget {
  const _QuickReplies({required this.onPressed});

  final ValueChanged<String> onPressed;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final replies =
        ref.watch(quickRepliesProvider).valueOrNull?.value ??
        firstQuickReplies(l10n);
    final c = context.colors;
    return SizedBox(
      width: double.infinity,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: FbSpace.page,
        child: Row(
          spacing: FbSpace.x2,
          children: [
            for (final reply in replies)
              FbChip(label: reply, onTap: () => onPressed(reply)),
            Semantics(
              button: true,
              label: l10n.chatQuickEdit,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                excludeFromSemantics: true,
                onTap: () => context.push(quickRepliesPath),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: FbTap(
                    onTap: () => context.push(quickRepliesPath),
                    color: c.card,
                    side: BorderSide(color: c.line),
                    borderRadius: FbRadius.fieldAll,
                    child: SizedBox(
                      width: 48,
                      height: 40,
                      child: Icon(
                        FbIcons.pencilSimple,
                        size: 20,
                        color: c.inkSoft,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A recording that waits: it can be heard first. Stands where the field was.
class _Recorded extends StatelessWidget {
  const _Recorded({required this.conversationId, required this.recording});

  final String conversationId;
  final Recording recording;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: FbRadius.fieldAll,
        border: Border.all(color: c.line),
      ),
      child: SizedBox(
        height: 52,
        child: LayoutBuilder(
          builder: (context, space) => VoicePlayer(
            conversationId: conversationId,
            id: recording.id,
            path: recording.path,
            voice: VoiceNote(length: recording.length, wave: recording.wave),
            color: c.ink,
            softColor: c.inkSoft,
            // The button, the time and the speed need the rest.
            bars: math.min(28, ((space.maxWidth - 150) / 5).floor()),
          ),
        ),
      ),
    );
  }
}

class _AboveRecording extends StatelessWidget {
  const _AboveRecording({required this.isCut, required this.onDiscard});

  /// Something else needed the microphone, for example a call.
  final bool isCut;
  final VoidCallback onDiscard;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.only(start: 6, end: 20),
    child: Row(
      children: [
        FbButton.quiet(
          context.l10n.coreDelete,
          icon: FbIcons.trash,
          dense: true,
          onPressed: onDiscard,
        ),
        const SizedBox(width: FbSpace.item),
        Expanded(
          child: isCut
              ? Text(
                  context.l10n.chatInterrupted,
                  textAlign: TextAlign.end,
                  style: context.type.caption.tinted(context.colors.inkSoft),
                )
              : const SizedBox.shrink(),
        ),
      ],
    ),
  );
}

/// Four thousand characters, counted as the server does. An emoji at the end is not cut
/// in half.
class _Fits extends TextInputFormatter {
  _Fits({required this.onTooLong});

  static const most = 4000;

  final VoidCallback onTooLong;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    if (newValue.text.length <= most) return newValue;
    onTooLong();
    final fitting = StringBuffer();
    for (final sign in newValue.text.characters) {
      if (fitting.length + sign.length > most) break;
      fitting.write(sign);
    }
    final text = fitting.toString();
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(
        offset: math.min(newValue.selection.end, text.length),
      ),
    );
  }
}
