import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/chat/ui/waveform.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Voice messages: what the finger on the microphone does, and what is on the screen
/// while the phone listens.
///
/// Held and let go, a recording is sent. Slid away towards the start of the line it is
/// thrown away, slid up to the lock it goes on without the finger.
class HoldToTalk extends ConsumerStatefulWidget {
  const HoldToTalk({
    required this.conversationId,
    required this.builder,
    super.key,
  });

  final String conversationId;

  /// The page below.
  final Widget Function(HoldToTalkState talking) builder;

  static const toDiscard = 120.0;
  static const toLock = 72.0;

  @override
  ConsumerState<HoldToTalk> createState() => HoldToTalkState();
}

class HoldToTalkState extends ConsumerState<HoldToTalk> {
  late final Recorder _recorder;
  late final AppLifecycleListener _app;

  /// How far the finger has gone: away to the start side, and up.
  final _slide = ValueNotifier(Offset.zero);
  bool _isHeld = false;

  String get _id => widget.conversationId;

  @override
  void initState() {
    super.initState();
    _recorder = ref.read(recorderProvider(_id).notifier);
    _app = AppLifecycleListener(onHide: () => unawaited(_recorder.interrupt()));
  }

  @override
  void dispose() {
    _app.dispose();
    _slide.dispose();
    // Not in the middle of taking the page down.
    scheduleMicrotask(() => unawaited(_recorder.interrupt()));
    super.dispose();
  }

  /// The finger is on the microphone.
  Future<void> press() async {
    if (_isHeld) return;
    _isHeld = true;
    _slide.value = Offset.zero;
    unawaited(HapticFeedback.mediumImpact());
    await _begin(_recorder.hold);
  }

  /// For whoever cannot hold a button.
  Future<void> beginHandsFree() => _begin(_recorder.begin);

  Future<void> _begin(Future<RecorderProblem?> Function() start) async {
    // It would be heard in the recording.
    unawaited(ref.read(playerProvider(_id).notifier).stop());
    final problem = await start();
    if (problem == null || !mounted) return;
    final l10n = context.l10n;
    switch (problem) {
      case RecorderProblem.allowedNow:
        showFbToast(context, l10n.chatAllowedNow);
      case RecorderProblem.noRoom:
        showFbToast(context, l10n.chatNoRoom);
      case RecorderProblem.failed:
        showFbToast(context, l10n.chatRecordFailed);
      case RecorderProblem.notAllowed:
        if (!context.isInFront) return;
        final isOpening = await showFbSheet<bool>(
          context,
          builder: (context) => FbSheet(
            title: l10n.chatNotAllowedTitle,
            actions: [
              FbButton(
                l10n.chatNotAllowedOpen,
                onPressed: () => Navigator.pop(context, true),
              ),
              FbButton.outline(
                l10n.coreClose,
                onPressed: () => Navigator.pop(context),
              ),
            ],
            children: const [],
          ),
        );
        if (isOpening != true || !mounted) return;
        final isAllowedNow = await _recorder.openSettings();
        if (isAllowedNow && mounted) showFbToast(context, l10n.chatAllowedNow);
    }
  }

  /// The finger has moved, seen from where it came down.
  void move(Offset by) {
    if (!_isHeld || !mounted) return;
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    final away = math.max(0, isRtl ? by.dx : -by.dx).toDouble();
    final up = math.max(0, -by.dy).toDouble();
    if (away >= HoldToTalk.toDiscard) {
      _isHeld = false;
      _slide.value = Offset.zero;
      unawaited(HapticFeedback.mediumImpact());
      unawaited(discard());
    } else if (up >= HoldToTalk.toLock) {
      _isHeld = false;
      _slide.value = Offset.zero;
      unawaited(HapticFeedback.mediumImpact());
      _recorder.lock();
    } else {
      _slide.value = away > up ? Offset(away, 0) : Offset(0, up);
    }
  }

  /// The finger is gone. [isCancelled]: the system has taken it, for example because it
  /// asks for the microphone.
  Future<void> release({required bool isCancelled}) async {
    if (!_isHeld || !mounted) return;
    _isHeld = false;
    _slide.value = Offset.zero;
    final now = ref.read(recorderProvider(_id));
    if (isCancelled) {
      await _recorder.interrupt();
    } else if (now.isOpen && now.length < Recorder.shortest) {
      unawaited(_recorder.discard());
      showFbToast(context, context.l10n.chatHoldToTalk);
    } else if (now.isListening) {
      await send();
    }
  }

  Future<void> stop() => _recorder.end();

  Future<void> send() async {
    final (id, actions) = (_id, ref.read(chatActionsProvider));
    final recording = await _recorder.take();
    if (recording != null) {
      await actions.speak(id, recording);
    } else if (mounted) {
      showFbToast(context, context.l10n.chatRecordLost);
    }
  }

  Future<void> discard() async {
    final id = _id;
    final phone = ProviderScope.containerOf(context, listen: false);
    final recording = await _recorder.discard();
    if (recording == null || recording.length < Recorder.shortest) return;
    if (!mounted) return;
    showFbToast(
      context,
      context.l10n.chatDiscarded,
      actionLabel: context.l10n.chatUndo,
      // The message can outlive this page. The recording then waits in the next one.
      onAction: () =>
          phone.read(recorderProvider(id).notifier).restore(recording),
    );
  }

  @override
  Widget build(BuildContext context) {
    final recorder = recorderProvider(_id);
    ref.listen(recorder.select((now) => now.stop), (_, stop) {
      if (stop == RecorderStop.limit) unawaited(send());
    });
    final isOpen = ref.watch(recorder.select((now) => now.isOpen));
    return Stack(
      children: [
        widget.builder(this),
        if (isOpen)
          Positioned.fill(
            // It lies above the page, not in it.
            child: Material(
              type: MaterialType.transparency,
              child: _Listening(talking: this, slide: _slide),
            ),
          ),
      ],
    );
  }
}

/// Time, voice and the way out, in the place of the field. The microphone has grown and
/// is lit for as long as the phone listens.
class _Listening extends ConsumerWidget {
  const _Listening({required this.talking, required this.slide});

  final HoldToTalkState talking;
  final ValueNotifier<Offset> slide;

  static const _circle = 84.0;

  /// Where the words end, a little away from the circle and what the finger covers.
  static const _end = 8 + _circle + 28;

  /// The button "Delete" stands on the margin with its sign: what it has beside its word,
  /// and where it begins.
  static const _besideDelete = 14 + 20 + 6 + 14;
  static const _delete = 6.0;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final now = ref.watch(recorderProvider(talking.widget.conversationId));
    final isHandsFree = now.stage == RecorderStage.handsFree;
    final safe = MediaQuery.paddingOf(context).bottom;

    // The words stand where they would without the 48 a finger needs.
    final scaler = MediaQuery.textScalerOf(context);
    final first = math.max(32, scaler.scale(26)).toDouble();
    final second = scaler.scale(t.caption.fontSize!) * t.caption.height!;
    final middle = 12 + first + 4 + second / 2;
    final reach = math.max(48, 2 * second).toDouble();

    // What one reads beside "Delete" once the finger is gone. When one line is too short
    // for both, it goes below: beside the circle that sends.
    final said = now.hearsNothing ? l10n.chatHearsNothing : l10n.chatSend;
    final style = now.hearsNothing ? t.caption.tinted(c.warn) : t.label;
    final isBelow =
        isHandsFree &&
        _delete +
                _besideDelete +
                widthOf(context, l10n.coreDelete, t.label) +
                widthOf(context, said, style) +
                _end >
            MediaQuery.sizeOf(context).width;
    // Alone on its line it may be the stronger one, as it is meant.
    final alone = now.hearsNothing ? style : t.heading;
    final high = heightOf(
      context,
      said,
      alone,
      width: MediaQuery.sizeOf(context).width - FbSpace.margin - _end,
    );
    // Its middle is that of the circle.
    final low = math.max(8, 4 + _circle / 2 - high / 2).toDouble();
    final height = isBelow
        ? middle + reach / 2 + high + low
        : math.max(middle + second / 2 + 14, middle + reach / 2);

    final time = Text(
      now.isListening
          ? context.format.countdown(Duration(seconds: now.length.inSeconds))
          : context.format.recording(now.length),
      style: t.heading.tabular.tinted(
        now.left <= const Duration(seconds: 10) ? c.warn : c.ink,
      ),
    );

    final hint = now.hearsNothing
        ? Text(l10n.chatHearsNothing, style: t.caption.tinted(c.warn))
        : ValueListenableBuilder(
            valueListenable: slide,
            builder: (context, slide, child) => Opacity(
              opacity: 1 - slide.dx / HoldToTalk.toDiscard,
              child: child,
            ),
            child: Row(
              children: [
                Transform.translate(
                  offset: Offset(
                    Directionality.of(context) == TextDirection.rtl ? 3 : -3,
                    0,
                  ),
                  child: Icon(FbIcons.caretLeft, size: 16, color: c.inkSoft),
                ),
                const SizedBox(width: 1),
                Expanded(
                  child: Text(
                    l10n.chatSlideToCancel,
                    style: t.caption.tinted(c.inkSoft),
                  ),
                ),
              ],
            ),
          );

    return Stack(
      children: [
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          height: height + safe,
          child: ColoredBox(color: c.ground),
        ),
        PositionedDirectional(
          start: FbSpace.margin,
          end: _end,
          bottom: safe + height - 12 - first,
          height: first,
          child: Row(
            textDirection: TextDirection.ltr,
            children: [
              // Does not push the waveform when it gets a digit more.
              ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 40),
                child: time,
              ),
              const SizedBox(width: FbSpace.x4),
              Expanded(child: _LiveWave(now.levels)),
            ],
          ),
        ),
        PositionedDirectional(
          start: isHandsFree ? _delete : FbSpace.margin,
          end: _end,
          bottom: safe + height - middle - reach / 2,
          height: reach,
          child: isHandsFree
              ? Row(
                  children: [
                    FbButton.quiet(
                      l10n.coreDelete,
                      icon: FbIcons.trash,
                      dense: true,
                      onPressed: talking.discard,
                    ),
                    if (!isBelow) Expanded(child: _Said(said, style, now)),
                  ],
                )
              : Align(alignment: AlignmentDirectional.centerStart, child: hint),
        ),
        if (isBelow)
          PositionedDirectional(
            start: FbSpace.margin,
            end: _end,
            bottom: safe + low,
            child: _Said(said, alone, now),
          ),
        PositionedDirectional(
          end: 26,
          bottom: safe + 98,
          child: _Lock(isHandsFree: isHandsFree, onStop: talking.stop),
        ),
        ValueListenableBuilder(
          valueListenable: slide,
          builder: (context, slide, child) => PositionedDirectional(
            end: 8 + slide.dx,
            bottom: safe + 4 + slide.dy,
            child: child!,
          ),
          child: _Voice(stage: now.stage, onSend: talking.send),
        ),
      ],
    );
  }
}

/// What one reads beside the circle. A screen reader hears "Send" from the circle itself.
class _Said extends StatelessWidget {
  const _Said(this.words, this.style, this.now);

  final String words;
  final TextStyle style;
  final RecorderState now;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    excluding: !now.hearsNothing,
    child: Text(words, textAlign: TextAlign.end, style: style),
  );
}

/// The last seconds, as loud as they were. The newest is on the right.
class _LiveWave extends StatelessWidget {
  const _LiveWave(this.levels);

  final List<int> levels;

  /// Levels in one bar, about an eighth of a second.
  static const _together = 2;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: LayoutBuilder(
      builder: (context, space) {
        final bars = [
          for (var i = 0; i + _together <= levels.length; i += _together)
            math.max(levels[i], levels[i + 1]),
        ];
        final fitting = Waveform.barsIn(space.maxWidth);
        return Align(
          // check:ignore a voice runs from left to right in every language
          alignment: Alignment.centerLeft,
          child: Waveform(
            bars.sublist(math.max(0, bars.length - fitting)),
            color: context.colors.ink,
          ),
        );
      },
    ),
  );
}

/// The way to let go. Up here the recording goes on by itself, and then this is where it
/// stops.
class _Lock extends StatelessWidget {
  const _Lock({required this.isHandsFree, required this.onStop});

  final bool isHandsFree;
  final VoidCallback onStop;

  @override
  Widget build(BuildContext context) {
    final disc = Padding(
      padding: const EdgeInsets.all(2),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: context.colors.card,
          shape: BoxShape.circle,
          boxShadow: [fbShadow(context)],
        ),
        child: SizedBox.square(
          dimension: 44,
          child: Icon(
            isHandsFree ? FbIconsFill.stop : FbIcons.lockSimple,
            size: 20,
          ),
        ),
      ),
    );
    if (!isHandsFree) return ExcludeSemantics(child: disc);
    return Semantics(
      button: true,
      label: context.l10n.chatStop,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onStop,
        child: disc,
      ),
    );
  }
}

/// The microphone in the hand. Without a finger it becomes the button that sends.
class _Voice extends StatelessWidget {
  const _Voice({required this.stage, required this.onSend});

  final RecorderStage stage;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isLit = stage != RecorderStage.starting;
    final isHandsFree = stage == RecorderStage.handsFree;
    final circle = FbTap(
      onTap: isHandsFree ? onSend : null,
      color: isLit ? c.sun : c.action,
      pressedColor: c.onSun.withValues(alpha: 0.14),
      shape: const CircleBorder(),
      child: SizedBox.square(
        dimension: _Listening._circle,
        child: Icon(
          isHandsFree ? FbIconsFill.paperPlaneTilt : FbIconsFill.microphone,
          size: 32,
          color: isLit ? c.onSun : c.onAction,
        ),
      ),
    );
    return Semantics(
      button: isHandsFree,
      label: isHandsFree ? context.l10n.chatSend : null,
      child: TweenAnimationBuilder(
        tween: Tween<double>(
          begin: context.reduceMotion ? 1 : 52 / _Listening._circle,
          end: 1,
        ),
        duration: FbMotion.fast,
        curve: FbMotion.ease,
        builder: (context, scale, child) =>
            Transform.scale(scale: scale, child: child),
        child: circle,
      ),
    );
  }
}
