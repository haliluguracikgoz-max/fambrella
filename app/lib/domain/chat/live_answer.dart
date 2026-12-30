import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// An answer of the server that goes on living: what arrives over the live connection
/// is applied to it, and every change is written to the phone. So a conversation opens
/// without internet exactly as it was left. `cachedRead` keeps whole answers only.
class LiveAnswer<T> {
  LiveAnswer(
    this._ref, {
    required this.path,
    required T Function(Object? json) decode,
    required Json Function(T value) encode,
    required T Function(T? known, T answer) merge,
    required void Function(AsyncValue<Cached<T>> state) show,
  }) : _decode = decode,
       _encode = encode,
       _merge = merge,
       _show = show,
       _store = _ref.watch(cacheStoreProvider) {
    // Somebody else has signed in: begin again.
    _ref.watch(accountKeyProvider);
    final resyncs = _ref.watch(liveProvider).resyncs.listen((_) {
      refreshSoon();
    });
    _ref
      ..listen(networkProvider, (before, now) {
        final isBack = now.valueOrNull == true && before?.valueOrNull == false;
        if (isBack && (_now == null || _now?.problem != null)) refreshSoon();
      })
      ..onDispose(() {
        _disposed = true;
        _soon?.cancel();
        _saving?.cancel();
        unawaited(resyncs.cancel());
      });
    _keepForAMoment();
  }

  final Ref _ref;

  /// Below `/v1`. Also the name under which the phone keeps it.
  final String path;
  final T Function(Object? json) _decode;
  final Json Function(T value) _encode;
  final T Function(T? known, T answer) _merge;
  final void Function(AsyncValue<Cached<T>> state) _show;
  final CacheStore _store;

  Cached<T>? _now;
  bool _disposed = false;
  Timer? _soon;
  Timer? _saving;
  Future<void>? _running;
  bool _again = false;

  /// What happened while the server was answering. It may be missing in the answer.
  final _meanwhile = <T Function(T value)>[];

  T? get value => _now?.value;

  Future<Cached<T>> load() async {
    final saved = await _saved();
    if (saved != null && !_disposed) {
      _now = saved;
      _show(AsyncData(saved));
    }
    final first = _fetch();
    _running = first.then<void>((_) {}, onError: (_) {}).whenComplete(_next);
    try {
      return await first;
    } on ApiError catch (e) {
      final known = _now;
      if (known == null || _isFinal(e)) rethrow;
      return _now = known.withProblem(e);
    }
  }

  /// Asks again. Keeps what is shown while waiting and when it fails.
  Future<void> refresh() {
    if (_running case final running?) {
      _again = true;
      return running;
    }
    return _running = _refresh().whenComplete(_next);
  }

  /// Several reasons in a row are one question.
  void refreshSoon() {
    _soon?.cancel();
    _soon = Timer(const Duration(milliseconds: 300), () {
      if (!_disposed) unawaited(refresh());
    });
  }

  /// Something changed, here or on the server. [change] may see the same thing twice, so
  /// it must not count anything that is there already.
  void apply(T Function(T value) change) {
    if (_disposed) return;
    if (_running != null) _meanwhile.add(change);
    final known = _now;
    if (known == null) return;
    _now = known.withValue(change(known.value));
    _show(AsyncData(_now!));
    _save();
  }

  void _next() {
    _running = null;
    if (!_again || _disposed) return;
    _again = false;
    unawaited(refresh());
  }

  Future<void> _refresh() async {
    try {
      final answer = await _fetch();
      if (!_disposed) _show(AsyncData(answer));
    } on ApiError catch (e, stack) {
      if (_disposed) return;
      final known = _now;
      if (known != null && !_isFinal(e)) {
        _now = known.withProblem(e);
        _show(AsyncData(_now!));
      } else {
        _now = null;
        _show(AsyncError(e, stack));
      }
    }
  }

  Future<Cached<T>> _fetch() async {
    _meanwhile.clear();
    final json = await _ref.read(apiProvider).get(path);
    final value = _meanwhile.fold(
      _merge(_now?.value, _decode(json)),
      (value, change) => change(value),
    );
    _meanwhile.clear();
    final answer = Cached(value, at: clock.now());
    if (!_disposed) {
      _now = answer;
      _save();
    }
    return answer;
  }

  Future<Cached<T>?> _saved() async {
    try {
      final entry = await _store.read(path);
      return entry == null ? null : Cached(_decode(entry.json), at: entry.at);
    } on Object {
      // Written by an older version of the app.
      await _store.remove(path);
      return null;
    }
  }

  /// Not on every single mark. What is still waiting when somebody signs out is
  /// dropped, not written.
  void _save() {
    _saving ??= Timer(const Duration(milliseconds: 500), () {
      _saving = null;
      final known = _now;
      if (_disposed || known == null) return;
      unawaited(_store.write(path, _encode(known.value), known.at));
    });
  }

  /// It is gone or no longer ours: do not go on showing it.
  bool _isFinal(ApiError e) {
    final isFinal = e.isGone || e.code == ApiErrorCode.forbidden;
    if (isFinal) {
      _saving?.cancel();
      _saving = null;
      unawaited(_store.remove(path));
    }
    return isFinal;
  }

  /// Going back a moment later does not start from zero.
  void _keepForAMoment() {
    final link = _ref.keepAlive();
    Timer? timer;
    _ref
      ..onCancel(() => timer = Timer(const Duration(seconds: 45), link.close))
      ..onResume(() => timer?.cancel())
      ..onDispose(() => timer?.cancel());
  }
}
