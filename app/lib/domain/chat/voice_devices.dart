import 'dart:async';

import 'package:just_audio/just_audio.dart';
import 'package:record/record.dart';

/// What voice messages need from the microphone.
abstract class Microphone {
  /// The one of the phone. Tests put another one here.
  static Microphone Function() open = PhoneMicrophone.new;

  /// Whether we may listen. With [ask] the system asks the person, once or twice in the
  /// life of the app; after that it says no by itself.
  Future<bool> isAllowed({required bool ask});

  Future<void> start(String path);

  /// How loud it is, from 0 to 100, about sixteen times a second.
  Stream<int> get levels;

  /// Something else needs the sound, for example a call, or nothing can be written any
  /// more. What was recorded until then is there after [stop].
  Stream<void> get interruptions;

  Future<void> stop();
  Future<void> dispose();
}

class PhoneMicrophone extends Microphone {
  final _recorder = AudioRecorder();

  /// Speech in good quality, about 240 KB a minute.
  static const _config = RecordConfig(
    bitRate: 32000,
    sampleRate: 24000,
    numChannels: 1,
    autoGain: true,
    noiseSuppress: true,
    // A headset takes a second or two until it listens. The first words would be lost.
    androidConfig: AndroidRecordConfig(manageBluetooth: false),
  );

  /// In a quiet room about -50 dB, next to a loud voice about -5 dB.
  static const _quiet = -50.0;
  static const _loud = -5.0;

  @override
  Future<bool> isAllowed({required bool ask}) =>
      _recorder.hasPermission(request: ask);

  @override
  Future<void> start(String path) => _recorder.start(_config, path: path);

  @override
  Stream<int> get levels => _recorder
      .onAmplitudeChanged(const Duration(milliseconds: 60))
      .map((amplitude) {
        final part = (amplitude.current - _quiet) / (_loud - _quiet);
        return part.isFinite ? (part.clamp(0, 1) * 100).round() : 0;
      });

  @override
  Stream<void> get interruptions => _recorder
      .onStateChanged()
      .map((state) => state == RecordState.pause)
      .handleError((_) {})
      .where((isPaused) => isPaused);

  @override
  Future<void> stop() => _recorder.stop();

  @override
  Future<void> dispose() => _recorder.dispose();
}

/// What voice messages need from the loudspeaker.
abstract class Loudspeaker {
  /// The one of the phone. Tests put another one here.
  static Loudspeaker Function() open = PhoneLoudspeaker.new;

  /// Throws when the file cannot be played.
  Future<void> load(String path);
  Future<void> play();
  Future<void> pause();
  Future<void> seek(Duration to);
  Future<void> setSpeed(double speed);

  Stream<Duration> get positions;

  /// Also false when a call or another app takes over.
  Stream<bool> get playing;
  Stream<void> get finished;

  Future<void> dispose();
}

class PhoneLoudspeaker extends Loudspeaker {
  final _player = AudioPlayer();

  @override
  Future<void> load(String path) => _player.setFilePath(path);

  @override
  Future<void> play() async {
    // Its future ends with the sound, and nobody here waits for that.
    unawaited(_player.play());
  }

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> seek(Duration to) => _player.seek(to);

  @override
  Future<void> setSpeed(double speed) => _player.setSpeed(speed);

  @override
  Stream<Duration> get positions => _player.positionStream;

  @override
  Stream<bool> get playing => _player.playingStream;

  @override
  Stream<void> get finished => _player.processingStateStream.where(
    (state) => state == ProcessingState.completed,
  );

  @override
  Future<void> dispose() => _player.dispose();
}
