import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:just_audio/just_audio.dart';

/// What one hears after an action, for whoever cannot see the words well.
enum BigSound {
  /// It has arrived.
  done('arrive'),

  /// It is noted, and nobody has heard of it yet.
  noted('soft');

  const BigSound(this.file);

  /// In `assets/sounds`.
  final String file;
}

/// Plays one of the two sounds.
final bigSoundProvider = Provider<Future<void> Function(BigSound sound)>((ref) {
  final player = AudioPlayer(handleAudioSessionActivation: false);
  ref.onDispose(() => unawaited(player.dispose()));
  return (sound) => quietly(() async {
    await player.setAsset('assets/sounds/${sound.file}.wav');
    await player.play();
  });
});
