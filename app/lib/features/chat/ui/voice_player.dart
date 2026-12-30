import 'dart:math' as math;

import 'package:fambrella/features/chat/data/chat_providers.dart';
import 'package:fambrella/features/chat/data/player.dart';
import 'package:fambrella/features/chat/data/recorder.dart';
import 'package:fambrella/features/chat/ui/waveform.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A recording that can be heard: the button, how it sounds, how long it is. 48 high.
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
      // A triangle looks centred when it stands a little further.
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

    final time = Text(
      format.countdown(
        Duration(
          seconds: isActive
              ? playback.position.inSeconds
              : (total / 1000).round().clamp(1, 1 << 20),
        ),
      ),
      style: context.type.caption.tabular.tinted(softColor),
    );
    final end = isActive
        ? Semantics(
            button: true,
            label: l10n.chatSpeed(speed: _speed(format, playback.speed)),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: _player(ref).changeSpeed,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  padding: const EdgeInsets.only(left: 12, right: 8),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ExcludeSemantics(child: time),
                      const SizedBox(width: 6),
                      _SpeedMark(
                        l10n.chatSpeed(speed: _speed(format, playback.speed)),
                        color: color,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          )
        : Padding(
            padding: const EdgeInsets.only(left: 12, right: 8),
            child: ExcludeSemantics(child: time),
          );

    return Directionality(
      textDirection: TextDirection.ltr,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          button,
          const SizedBox(width: 4),
          wave,
          Flexible(child: end),
        ],
      ),
    );
  }

  static String _speed(FbFormat format, double speed) =>
      format.number(speed == speed.roundToDouble() ? speed.round() : speed);
}

class _SpeedMark extends StatelessWidget {
  const _SpeedMark(this.text, {required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: color.withValues(alpha: 0.1),
      borderRadius: const BorderRadius.all(Radius.circular(8)),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      child: ExcludeSemantics(
        child: Text(text, style: context.type.caption.tabular.tinted(color)),
      ),
    ),
  );
}
