import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/domain/chat/message.dart';
import 'package:fambrella/domain/chat/recordings.dart';
import 'package:fambrella/domain/chat/voice_devices.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

enum RecorderStage {
  idle,

  /// The microphone opens, or the system is asking for the permission.
  starting,

  /// For as long as the finger stays on the button.
  held,

  /// Goes on by itself.
  handsFree,

  /// Recorded and not sent yet: one can listen to it first.
  ready,
}

/// Why a recording ended without the person ending it.
enum RecorderStop { limit, interruption }

/// Why there is no recording.
enum RecorderProblem {
  /// The person has just allowed it. Their finger is no longer on the button.
  allowedNow,
  notAllowed,

  /// The phone is full.
  noRoom,
  failed,
}

@immutable
class RecorderState {
  const RecorderState({
    this.stage = RecorderStage.idle,
    this.length = Duration.zero,
    this.levels = const [],
    this.stop,
    this.recording,
  });

  final RecorderStage stage;
  final Duration length;

  /// How loud it was so far, from 0 to 100, one after the other.
  final List<int> levels;
  final RecorderStop? stop;

  /// What can be sent in [RecorderStage.ready].
  final Recording? recording;

  bool get isListening =>
      stage == RecorderStage.held || stage == RecorderStage.handsFree;
  bool get isIdle => stage == RecorderStage.idle;

  /// From the moment the finger is down until something is recorded.
  bool get isOpen => stage == RecorderStage.starting || isListening;

  Duration get left => Recorder.longest - length;

  /// Not even a breath for three seconds: something else has the microphone, usually a
  /// call. Android gives us silence then and no error.
  bool get hearsNothing =>
      isListening &&
      levels.length >= Recorder.silentAfter &&
      levels
          .skip(levels.length - Recorder.silentAfter)
          .every((level) => level == 0);
}

/// Records a voice message for one conversation. Nothing is sent from here.
final recorderProvider = NotifierProvider.autoDispose
    .family<Recorder, RecorderState, String>(Recorder.new);

class Recorder extends AutoDisposeFamilyNotifier<RecorderState, String> {
  static const longest = Duration(minutes: 2);

  /// Nobody says anything in less. The finger has only tapped.
  static const shortest = Duration(seconds: 1);

  /// Levels, about three seconds.
  static const silentAfter = 48;

  /// Bars of a voice message, see `VoiceNote.wave`.
  static const bars = 48;

  late FbCore _phone;
  late CacheStore _store;
  Microphone? _microphone;
  final _listening = <StreamSubscription<void>>[];
  Timer? _ticks;
  Stopwatch? _watch;
  late Recording _recording;

  /// Counts the recordings, because the microphone can open after the finger is gone.
  int _turn = 0;

  /// The finger was at the lock before the microphone was open.
  bool _isLocked = false;

  /// It opens and closes one after the other, however fast somebody taps.
  Future<void> _busy = Future.value();

  /// A recording outlives the page it was begun on.
  KeepAliveLink? _alive;
  bool _isGone = false;

  @override
  RecorderState build(String arg) {
    _phone = ref.watch(fbCoreProvider);
    _store = ref.watch(cacheStoreProvider);
    ref
      // Nobody hears what the person before them has left on this phone.
      ..watch(accountKeyProvider)
      ..onDispose(() {
        _isGone = true;
        _turn++;
        _hangUp();
        _letGo();
        unawaited(_microphone?.dispose());
        _microphone = null;
      });
    _isGone = false;
    unawaited(_recall());
    return const RecorderState();
  }

  String get _key => 'chat/recording/$arg';

  /// What waits to be sent is still there when Android has closed the app meanwhile, for
  /// example during a call.
  Future<void> _recall() async {
    final turn = _turn;
    final recordings = ref.read(recordingsProvider);
    final saved = (await _store.read(_key))?.json;
    if (saved is! Json) return;
    final id = saved.str('id');
    final file = await recordings.find(id);
    if (file == null || turn != _turn || !state.isIdle) return;
    final voice = VoiceNote.fromJson(saved);
    restore(
      Recording(
        id: id,
        path: file.path,
        length: voice.length,
        wave: voice.wave,
      ),
      stop: saved.flag('isCut') ? RecorderStop.interruption : null,
    );
  }

  /// On a full phone it simply is not kept.
  void _keep(Recording recording, RecorderStop? stop) {
    final voice = VoiceNote(length: recording.length, wave: recording.wave);
    unawaited(
      quietly(
        () => _store.write(_key, {
          ...voice.toJson(),
          'id': recording.id,
          'isCut': stop == RecorderStop.interruption,
        }, clock.now()),
      ),
    );
  }

  void _letGo() {
    _alive?.close();
    _alive = null;
  }

  Future<T> _inTurn<T>(Future<T> Function() work) {
    final result = _busy.then((_) => work());
    _busy = result.then<void>((_) {}, onError: (_) {});
    return result;
  }

  /// The finger is on the button. Null when it records.
  Future<RecorderProblem?> hold() => _start(RecorderStage.held);

  /// Begins without a finger, for whoever cannot hold a button.
  Future<RecorderProblem?> begin() => _start(RecorderStage.handsFree);

  /// It goes on without the finger.
  void lock() {
    if (state.stage == RecorderStage.starting) _isLocked = true;
    if (state.stage == RecorderStage.held) _show(RecorderStage.handsFree);
  }

  Future<RecorderProblem?> _start(RecorderStage stage) async {
    if (!state.isIdle) return null;
    final turn = ++_turn;
    _isLocked = false;
    _alive ??= ref.keepAlive();
    state = const RecorderState(stage: RecorderStage.starting);
    final problem = await _inTurn(() => _open(stage, turn));
    if (problem != null && turn == _turn) {
      state = const RecorderState();
      _letGo();
    }
    return problem;
  }

  Future<RecorderProblem?> _open(RecorderStage stage, int turn) async {
    // Given up while it was not its turn yet.
    if (turn != _turn) return null;
    final microphone = _microphone ??= Microphone.open();
    try {
      if (!await microphone.isAllowed(ask: false)) {
        return await microphone.isAllowed(ask: true)
            ? RecorderProblem.allowedNow
            : RecorderProblem.notAllowed;
      }
      if (turn != _turn) return null;
      final id = const Uuid().v4();
      final path = await ref.read(recordingsProvider).place(id);
      if (turn != _turn) return null;
      _recording = Recording(id: id, path: path);
      await microphone.start(path);
      if (turn != _turn) {
        await microphone.stop();
        return null;
      }
    } on FileSystemException {
      return RecorderProblem.noRoom;
    } on Exception {
      return RecorderProblem.failed;
    }
    _watch = clock.stopwatch()..start();
    _listening
      ..add(microphone.levels.listen(_heard))
      ..add(
        microphone.interruptions.listen((_) => end(RecorderStop.interruption)),
      );
    _ticks = Timer.periodic(const Duration(milliseconds: 100), (_) => _tick());
    _keepScreenOn(true);
    _show(_isLocked ? RecorderStage.handsFree : stage);
    return null;
  }

  /// Shows what this app may do in the settings of the phone. True when somebody comes
  /// back and has allowed the microphone.
  Future<bool> openSettings() async {
    await quietly(_phone.openAppSettings);
    if (_isGone) return false;
    return (_microphone ??= Microphone.open()).isAllowed(ask: false);
  }

  void _show(RecorderStage stage) => state = RecorderState(
    stage: stage,
    length: _watch?.elapsed ?? Duration.zero,
    levels: state.levels,
  );

  void _heard(int level) {
    if (!state.isListening) return;
    state = RecorderState(
      stage: state.stage,
      length: state.length,
      levels: [...state.levels, level],
    );
  }

  void _tick() {
    if (!state.isListening) return;
    _show(state.stage);
    if (state.length >= longest) unawaited(end(RecorderStop.limit));
  }

  /// Stops listening. The recording waits to be heard, sent or discarded.
  Future<void> end([RecorderStop? stop]) async {
    if (state.isListening) {
      final levels = state.levels;
      final recording = _close()!;
      state = RecorderState(
        stage: RecorderStage.ready,
        length: recording.length,
        levels: levels,
        stop: stop,
        recording: recording,
      );
      _keep(recording, stop);
    }
    await _busy;
  }

  /// Hangs up. What there is until now can be used once the microphone is closed.
  Recording? _close() {
    if (!state.isListening) return state.recording;
    final elapsed = _watch!.elapsed;
    _hangUp();
    // Whether there is something to send is seen in the file.
    unawaited(_inTurn(() => quietly(() async => _microphone?.stop())));
    return _recording.copyWith(
      length: elapsed < longest ? elapsed : longest,
      wave: waveOf(state.levels),
    );
  }

  /// The page or the app goes away. What was said until now is kept.
  Future<void> interrupt() async {
    if (_isGone || state.isIdle) return;
    final isWorthKeeping = !state.isOpen || state.length >= shortest;
    await (isWorthKeeping ? end(RecorderStop.interruption) : discard());
  }

  /// What was recorded, for sending. Null when the phone could not keep it. The recorder
  /// is free again.
  Future<Recording?> take() async {
    final recording = await discard();
    if (recording == null) return null;
    final file = File(recording.path);
    // An empty file has its header and nothing to hear.
    final isThere = file.existsSync() && file.lengthSync() > 1024;
    return isThere ? recording : null;
  }

  /// Throws it away. The file stays for a while, so that [restore] can bring it back.
  Future<Recording?> discard() async {
    final turn = ++_turn;
    final recording = _close();
    state = const RecorderState();
    if (recording != null) unawaited(quietly(() => _store.remove(_key)));
    await _busy;
    if (turn == _turn) _letGo();
    return recording;
  }

  void restore(Recording recording, {RecorderStop? stop}) {
    if (!state.isIdle) return;
    _alive ??= ref.keepAlive();
    state = RecorderState(
      stage: RecorderStage.ready,
      length: recording.length,
      levels: recording.wave,
      stop: stop,
      recording: recording,
    );
    _keep(recording, stop);
  }

  /// A dark screen would hide the page, and with it the recording would end.
  void _keepScreenOn(bool on) =>
      unawaited(quietly(() => _phone.keepScreenOn(on)));

  void _hangUp() {
    if (_ticks != null) _keepScreenOn(false);
    _ticks?.cancel();
    _ticks = null;
    _watch?.stop();
    for (final one in _listening) {
      unawaited(one.cancel());
    }
    _listening.clear();
  }

  /// The loudest moment of every part, as large as the loudest of all allows. A quiet
  /// voice has a shape too, silence has none.
  static List<int> waveOf(List<int> levels, {int count = bars}) {
    if (levels.isEmpty) return const [0];
    final parts = min(count, levels.length);
    final peaks = [
      for (var i = 0; i < parts; i++)
        levels
            .sublist(
              i * levels.length ~/ parts,
              (i + 1) * levels.length ~/ parts,
            )
            .reduce(max),
    ];
    final loudest = max(20, peaks.reduce(max));
    return [for (final peak in peaks) peak * 100 ~/ loudest];
  }
}
