import 'dart:async';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/domain/chat/chat_providers.dart';
import 'package:fambrella/domain/chat/recordings.dart';
import 'package:fambrella/domain/chat/voice_devices.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The one voice message that is being heard.
@immutable
class Playback {
  const Playback({
    this.id,
    this.isPlaying = false,
    this.isLoading = false,
    this.position = Duration.zero,
    this.speed = 1,
  });

  /// Of the message, or of a recording that is not sent yet.
  final String? id;
  final bool isPlaying;

  /// It is still on its way from the server.
  final bool isLoading;
  final Duration position;
  final double speed;

  Playback copyWith({
    bool? isPlaying,
    bool? isLoading,
    Duration? position,
    double? speed,
  }) => Playback(
    id: id,
    isPlaying: isPlaying ?? this.isPlaying,
    isLoading: isLoading ?? this.isLoading,
    position: position ?? this.position,
    speed: speed ?? this.speed,
  );
}

/// Plays the voice messages of one conversation, one after the other.
final playerProvider = NotifierProvider.autoDispose
    .family<Player, Playback, String>(Player.new);

class Player extends AutoDisposeFamilyNotifier<Playback, String> {
  static const speeds = [1.0, 1.5, 2.0];
  static const _speedKey = 'chat/speed';

  Loudspeaker? _speaker;
  final _listening = <StreamSubscription<void>>[];

  /// Counts what was asked for, because a file can arrive after something else was
  /// tapped.
  int _turn = 0;
  bool _isGone = false;

  @override
  Playback build(String arg) {
    _isGone = false;
    ref.onDispose(() {
      _isGone = true;
      _turn++;
      for (final one in _listening) {
        unawaited(one.cancel());
      }
      _listening.clear();
      unawaited(_speaker?.dispose());
      _speaker = null;
    });
    unawaited(_recallSpeed());
    return const Playback();
  }

  /// Plays or pauses. False when the recording could not be fetched or played.
  Future<bool> toggle(String id, {String? mediaId, String? path}) async {
    if (state.id == id && !state.isLoading) {
      if (state.isPlaying) {
        await _speaker?.pause();
      } else {
        await _speaker?.play();
      }
      return true;
    }
    final turn = ++_turn;
    await _speaker?.pause();
    state = Playback(id: id, isLoading: true, speed: state.speed);
    try {
      final file = path ?? await _file(id, mediaId);
      if (turn != _turn) return true;
      final speaker = _speaker ??= _open();
      await speaker.load(file);
      if (turn != _turn) return true;
      await speaker.setSpeed(state.speed);
      state = state.copyWith(isLoading: false);
      await speaker.play();
      unawaited(ref.read(heardProvider.notifier).add(id));
      return true;
    } on Exception {
      if (turn == _turn) state = Playback(speed: state.speed);
      return turn != _turn;
    }
  }

  Future<String> _file(String id, String? mediaId) async {
    final own = await ref.read(recordingsProvider).find(id);
    if (own != null) return own.path;
    final media = ref.read(mediaProvider);
    return (await media.file('/v1/media/$mediaId', ending: '.m4a')).path;
  }

  Loudspeaker _open() {
    final speaker = Loudspeaker.open();
    _listening
      ..add(
        speaker.positions.listen((position) {
          if (state.id != null && !state.isLoading) {
            state = state.copyWith(position: position);
          }
        }),
      )
      ..add(
        speaker.playing.listen((isPlaying) {
          if (state.id != null) state = state.copyWith(isPlaying: isPlaying);
        }),
      )
      ..add(speaker.finished.listen((_) => unawaited(_finished())));
    return speaker;
  }

  /// Goes on with the voice message that follows directly, if there is one.
  Future<void> _finished() async {
    final id = state.id;
    if (id == null || state.isLoading) return;
    await stop();
    if (_isGone) return;
    final messages =
        ref.read(timelineProvider(arg)).valueOrNull?.value.messages ?? const [];
    final next = messages
        .skipWhile((message) => message.id != id)
        .skip(1)
        .where((message) => !message.isDeleted)
        .firstOrNull;
    final mediaId = next?.voice?.mediaId;
    if (next == null || mediaId == null) return;
    await toggle(next.id, mediaId: mediaId);
  }

  Future<void> seek(Duration to) async {
    state = state.copyWith(position: to);
    await _speaker?.seek(to);
  }

  Future<void> stop() async {
    _turn++;
    state = Playback(speed: state.speed);
    await _speaker?.pause();
  }

  /// 1, 1.5, 2 and back to 1. It stays that way for the next ones.
  Future<void> changeSpeed() async {
    final next = speeds[(speeds.indexOf(state.speed) + 1) % speeds.length];
    state = state.copyWith(speed: next);
    final store = ref.read(cacheStoreProvider);
    await _speaker?.setSpeed(next);
    await store.write(_speedKey, next, clock.now());
  }

  Future<void> _recallSpeed() async {
    final saved = (await ref.read(cacheStoreProvider).read(_speedKey))?.json;
    if (!_isGone && speeds.contains(saved)) {
      state = state.copyWith(speed: (saved! as num).toDouble());
    }
  }
}

/// Which voice messages were played on this phone.
@immutable
class HeardVoices {
  const HeardVoices({this.since, this.ids = const {}});

  /// The phone knows nothing about earlier ones and does not call them new. Null until
  /// it has looked.
  final DateTime? since;
  final Set<String> ids;

  /// Whether [message] still waits to be heard. Its button is yellow then.
  bool isNew(ChatMessage message) {
    final since = this.since;
    return since != null &&
        !message.at.isBefore(since) &&
        !ids.contains(message.id);
  }
}

final heardProvider = NotifierProvider<Heard, HeardVoices>(Heard.new);

class Heard extends Notifier<HeardVoices> {
  static const _key = 'chat/heard';

  /// Recordings are kept for 90 days, so nobody needs longer.
  static const _most = 1000;

  CacheStore get _store => ref.read(cacheStoreProvider);

  @override
  HeardVoices build() {
    ref.watch(accountKeyProvider);
    unawaited(_recall());
    return const HeardVoices();
  }

  Future<void> _recall() async {
    final saved = (await _store.read(_key))?.json;
    if (saved is Json) {
      state = HeardVoices(
        since: saved.time('since'),
        ids: {...saved.strings('ids'), ...state.ids},
      );
    } else {
      // The first time on this phone. What came while it was being set up is new.
      state = HeardVoices(
        since: clock.now().subtract(const Duration(days: 1)),
        ids: state.ids,
      );
      await _save();
    }
  }

  Future<void> add(String id) async {
    if (state.ids.contains(id)) return;
    final all = [...state.ids, id];
    state = HeardVoices(
      since: state.since,
      ids: {...all.skip(max(0, all.length - _most))},
    );
    await _save();
  }

  Future<void> _save() async {
    final since = state.since;
    if (since == null) return;
    await _store.write(_key, {
      'since': timeToJson(since),
      'ids': [...state.ids],
    }, clock.now());
  }
}
