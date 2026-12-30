import 'dart:math' as math;

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/chat/ui/waveform.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A recording that can be heard: the button, how it sounds, how long it is. 48 high,
/// more in large text.
///
/// While it plays the time counts, a touch on it changes the speed, and a finger on the
/// waveform goes somewhere else. Sound runs the same way in every language, so all of
/// this stands from left to right in Arabic too.
class VoicePlayer extends ConsumerWidget {
  const VoicePlayer({
    required this.conversationId,
    required this.id,
    required this.voice,
    required this.color,
    required this.softColor,
    this.path,
    this.isNew = false,
    this.bars = 24,
    this.onLongPress,
    super.key,
  });

  final String conversationId;

  /// Of the message.
  final String id;
  final VoiceNote voice;

  /// On this phone, before it is sent.
  final String? path;
  final Color color;
  final Color softColor;

  /// Not heard yet: the button is lit.
  final bool isNew;
  final int bars;
  final VoidCallback? onLongPress;

  Player _player(WidgetRef ref) =>
      ref.read(playerProvider(conversationId).notifier);

  Future<void> _toggle(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final isPlaying = await _player(
      ref,
    ).toggle(id, mediaId: voice.mediaId, path: path);
    if (isPlaying || !context.mounted) return;
    final isOffline = ref.read(networkProvider).valueOrNull == false;
    showFbToast(
      context,
      isOffline ? l10n.chatVoiceOffline : l10n.chatVoiceFailed,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final l10n = context.l10n;
    final format = context.format;
    final playback = ref.watch(
      playerProvider(conversationId).select((now) => now.id == id ? now : null),
    );
    final isActive = playback != null && !playback.isLoading;
    final isPlaying = playback?.isPlaying ?? false;
    final total = math.max(1, voice.length.inMilliseconds);
    final part = isActive ? playback.position.inMilliseconds / total : 1.0;
    final levels = Recorder.waveOf(voice.wave, count: bars);

    void seek(double x) {
      final along = x / Waveform.widthOf(levels.length);
      _player(ref).seek(voice.length * along.clamp(0, 1));
    }

    final icon = Padding(
      // check:ignore a triangle looks centred when it stands a little further
      padding: EdgeInsets.only(left: isPlaying ? 0 : 2),
      child: Icon(
        isPlaying ? FbIconsFill.pause : FbIconsFill.play,
        size: 18,
        color: isNew ? c.onSun : color,
      ),
    );
    final button = Semantics(
      container: true,
      button: true,
      label: isPlaying ? l10n.chatPause : l10n.chatPlay,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        excludeFromSemantics: true,
        onTap: () => _toggle(context, ref),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          child: FbTap(
            onTap: () => _toggle(context, ref),
            onLongPress: onLongPress,
            color: isNew ? c.sun : Colors.transparent,
            shape: CircleBorder(
              side: isNew
                  ? BorderSide.none
                  : BorderSide(color: color, width: 1.5),
            ),
            child: SizedBox.square(
              dimension: 36,
              child: Center(
                child: playback?.isLoading ?? false
                    ? FbSpinner(size: 18, color: isNew ? c.onSun : color)
                    : icon,
              ),
            ),
          ),
        ),
      ),
    );

    final wave = GestureDetector(
      behavior: HitTestBehavior.opaque,
      excludeFromSemantics: true,
      onTapUp: (touch) =>
          isActive ? seek(touch.localPosition.dx) : _toggle(context, ref),
      onHorizontalDragUpdate: isActive
          ? (touch) => seek(touch.localPosition.dx)
          : null,
      onLongPress: onLongPress,
      child: SizedBox(
        height: 48,
        child: Center(
          child: Waveform(levels, color: color, played: part),
        ),
      ),
    );

    final style = context.type.caption.tabular.copyWith(height: _lineHeight);
    Widget figure(String text, Color color) => Text(
      text,
      maxLines: 1,
      softWrap: false,
      overflow: TextOverflow.visible,
      style: style.tinted(color),
    );
    final time = figure(
      format.countdown(
        Duration(
          seconds: isActive
              ? playback.position.inSeconds
              : (total / 1000).round().clamp(1, 1 << 20),
        ),
      ),
      softColor,
    );
    // Has room for both from the beginning, so that nothing moves aside when it begins
    // to play.
    final end = SizedBox(
      width: _endWidth(context),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: _height(context, style)),
        child: Padding(
          // check:ignore a voice runs from left to right in every language
          padding: const EdgeInsets.only(left: 4),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 2,
            children: [
              ExcludeSemantics(child: time),
              if (isActive)
                _SpeedMark(
                  color: color,
                  child: figure(
                    l10n.chatSpeed(speed: _speed(format, playback.speed)),
                    color,
                  ),
                ),
            ],
          ),
        ),
      ),
    );

    return Directionality(
      textDirection: TextDirection.ltr,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          button,
          const SizedBox(width: 4),
          wave,
          Flexible(
            child: isActive
                ? Semantics(
                    button: true,
                    label: l10n.chatSpeedNow(
                      speed: _speed(format, playback.speed),
                    ),
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: _player(ref).changeSpeed,
                      child: end,
                    ),
                  )
                : end,
          ),
        ],
      ),
    );
  }

  static const _toWave = 56.0;
  static const _lineHeight = 1.2;

  /// The time, the speed below it and a little air: more than 48 only in large text.
  static double _height(BuildContext context, TextStyle style) {
    final line =
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * _lineHeight;
    return math.max(48, 2 * line + 14);
  }

  /// "0:18" is 28 wide at the usual size of text.
  static double _endWidth(BuildContext context) =>
      20 + MediaQuery.textScalerOf(context).scale(28);

  /// How many bars there is room for in [width].
  static int barsIn(BuildContext context, double width) =>
      Waveform.barsIn(width - _toWave - _endWidth(context));

  static String _speed(FbFormat format, double speed) =>
      format.number(speed == speed.roundToDouble() ? speed.round() : speed);
}

class _SpeedMark extends StatelessWidget {
  const _SpeedMark({required this.color, required this.child});

  final Color color;
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: color.withValues(alpha: 0.1),
      borderRadius: const BorderRadius.all(Radius.circular(8)),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
      child: ExcludeSemantics(child: child),
    ),
  );
}
