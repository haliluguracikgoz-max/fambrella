import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cache_store.dart';
import 'package:fambrella/core/api/cached.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/core/services.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

export 'package:fambrella/core/api/cached.dart';
export 'package:fambrella/core/outbox/outbox.dart'
    show Outbox, OutboxFile, OutboxItem;

/// What to fetch: a path below `/v1` and its query.
@immutable
class ReadRequest {
  const ReadRequest(this.path, {this.query = const {}});

  final String path;
  final Map<String, Object?> query;

  String get key {
    final parts = [
      for (final MapEntry(:key, :value) in query.entries)
        if (value != null) '$key=$value',
    ]..sort();
    return parts.isEmpty ? path : '$path?${parts.join('&')}';
  }

  /// The family in the path, so that events of another family are ignored.
  String? get familyId =>
      RegExp('^/families/([^/?]+)').firstMatch(path)?.group(1);
}

/// Writes that are still in the outbox, shown on top of the last answer. The person
/// sees at once what they did, also without internet and after a restart.
@immutable
class Unsent<T> {
  const Unsent(this.queue, this.apply);

  /// The `queue` they were added to: `mood`.
  final String queue;

  /// The data as it will be when [OutboxItem.body] has arrived. A write that the
  /// server refuses is taken back by itself.
  final T Function(T current, OutboxItem item) apply;
}

typedef CachedProvider<T> =
    AutoDisposeAsyncNotifierProvider<CachedNotifier<T>, Cached<T>>;
typedef CachedProviderBy<T, A> =
    AutoDisposeAsyncNotifierProviderFamily<
      CachedNotifierBy<T, A>,
      Cached<T>,
      A
    >;

/// A read that works offline: it shows the last answer at once, fetches a new one,
/// and fetches again when the server says that something changed.
///
/// ```dart
/// final medsProvider = cachedRead(
///   request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/meds'),
///   decode: (json) => readList(json, Med.fromJson),
///   refreshOn: {'med.changed'},
/// );
/// ```
///
/// Show it with `FbData`. For writes there are two ways:
/// - [CachedAccess.change] when the person waits for the answer, like a setting;
/// - the outbox with [unsent] when the write must never be lost, like a dose.
CachedProvider<T> cachedRead<T>({
  required ReadRequest Function(Ref ref) request,
  required T Function(Object? json) decode,
  Set<String> refreshOn = const {},
  T? Function(T current, LiveEvent event)? patch,
  Unsent<T>? unsent,
}) => AsyncNotifierProvider.autoDispose<CachedNotifier<T>, Cached<T>>(
  () => CachedNotifier._(
    _Plan(
      request: request,
      decode: decode,
      refreshOn: refreshOn,
      patch: patch,
      unsent: unsent,
    ),
  ),
);

/// The same for reads with an argument, like the medicines of one member:
/// `ref.watch(dosesProvider(memberId))`.
CachedProviderBy<T, A> cachedReadBy<T, A>({
  required ReadRequest Function(Ref ref, A argument) request,
  required T Function(Object? json) decode,
  Set<String> refreshOn = const {},
  T? Function(T current, LiveEvent event)? patch,
  Unsent<T> Function(A argument)? unsent,
}) => AsyncNotifierProvider.autoDispose
    .family<CachedNotifierBy<T, A>, Cached<T>, A>(
      () => CachedNotifierBy._(
        (argument) => _Plan(
          request: (ref) => request(ref, argument),
          decode: decode,
          refreshOn: refreshOn,
          patch: patch,
          unsent: unsent?.call(argument),
        ),
      ),
    );

class _Plan<T> {
  const _Plan({
    required this.request,
    required this.decode,
    required this.refreshOn,
    required this.patch,
    required this.unsent,
  });

  final ReadRequest Function(Ref ref) request;
  final T Function(Object? json) decode;
  final Set<String> refreshOn;

  /// Applies an event that carries its data. Null means: fetch instead.
  final T? Function(T current, LiveEvent event)? patch;
  final Unsent<T>? unsent;
}

/// What screens may do with a cached read.
abstract interface class CachedAccess<T> {
  /// Fetches now. Keeps the shown data while waiting and when it fails.
  Future<void> refresh();

  /// Shows [next] at once, then runs [send]. If that fails, the earlier data comes
  /// back and the error is thrown.
  Future<void> change(T Function(T current) next, Future<void> Function() send);
}

/// Waiting, with nothing of what was shown before. A plain [AsyncLoading] keeps the old
/// value, and with it the page of another family or of another person.
class StartsEmpty<T> extends AsyncLoading<T> {
  const StartsEmpty();

  @override
  // ignore: invalid_use_of_internal_member, Riverpod has no other way to let go.
  AsyncValue<T> copyWithPrevious(
    AsyncValue<T> previous, {
    bool isRefresh = true,
  }) => this;
}

class CachedNotifier<T> extends AutoDisposeAsyncNotifier<Cached<T>>
    implements CachedAccess<T> {
  CachedNotifier._(this._plan);

  final _Plan<T> _plan;
  late _Reader<T> _reader;
  String? _shown;

  @override
  Future<Cached<T>> build() {
    _reader = _Reader(ref, _plan, () => state, (value) => state = value);
    // Another family or another person: start empty instead of showing the old data.
    if (_shown != null && _shown != _reader.key)
      state = StartsEmpty<Cached<T>>();
    _shown = _reader.key;
    return _reader.load();
  }

  @override
  Future<void> refresh() => _reader.refresh();

  @override
  Future<void> change(
    T Function(T current) next,
    Future<void> Function() send,
  ) => _reader.change(next, send);
}

class CachedNotifierBy<T, A>
    extends AutoDisposeFamilyAsyncNotifier<Cached<T>, A>
    implements CachedAccess<T> {
  CachedNotifierBy._(this._planFor);

  final _Plan<T> Function(A argument) _planFor;
  late _Reader<T> _reader;
  String? _shown;

  @override
  Future<Cached<T>> build(A arg) {
    _reader = _Reader(
      ref,
      _planFor(arg),
      () => state,
      (value) => state = value,
    );
    if (_shown != null && _shown != _reader.key)
      state = StartsEmpty<Cached<T>>();
    _shown = _reader.key;
    return _reader.load();
  }

  @override
  Future<void> refresh() => _reader.refresh();

  @override
  Future<void> change(
    T Function(T current) next,
    Future<void> Function() send,
  ) => _reader.change(next, send);
}

class _Reader<T> {
  _Reader(this._ref, this._plan, this._state, this._emit)
    : _request = _plan.request(_ref),
      _store = _ref.watch(cacheStoreProvider),
      _account = _ref.watch(accountKeyProvider) {
    _ref.onDispose(() {
      _disposed = true;
      _soon?.cancel();
    });
    _keepForAMoment();
    _followServer();
    _followOutbox();
  }

  final Ref _ref;
  final _Plan<T> _plan;
  final AsyncValue<Cached<T>> Function() _state;
  final void Function(AsyncValue<Cached<T>>) _emit;
  final ReadRequest _request;
  final CacheStore _store;
  final String? _account;

  /// The last answer, without what is still in the outbox.
  Cached<T>? _answer;

  /// Reached the server after the last answer.
  final _arrived = <OutboxItem>[];
  List<String> _applied = const [];

  bool _disposed = false;
  Timer? _soon;
  Future<void>? _running;
  bool _again = false;

  /// Whose data this is.
  String get key => '$_account ${_request.key}';

  Future<Cached<T>> load() async {
    final saved = await _saved();
    if (saved != null) _show(saved);
    try {
      return _withUnsent(_answer = await _fetch());
    } on ApiError catch (e) {
      final answer = _answer;
      if (answer == null || _isFinal(e)) rethrow;
      return _withUnsent(_answer = answer.withProblem(e));
    }
  }

  Future<void> refresh() {
    final running = _running;
    if (running != null) {
      // Something changed while we were asking: ask once more afterwards.
      _again = true;
      return running;
    }
    return _running = _refresh().whenComplete(() {
      _running = null;
      if (_again && !_disposed) {
        _again = false;
        unawaited(refresh());
      }
    });
  }

  Future<void> _refresh() async {
    try {
      _show(await _fetch());
    } on ApiError catch (e, stack) {
      final answer = _answer;
      if (answer != null && !_isFinal(e)) {
        _show(answer.withProblem(e));
      } else if (!_disposed) {
        _answer = null;
        _emit(AsyncError(e, stack));
      }
    }
  }

  Future<void> change(
    T Function(T current) next,
    Future<void> Function() send,
  ) async {
    final before = _answer;
    if (before != null) _show(before.withValue(next(before.value)));
    try {
      await send();
    } on Object {
      if (before != null) _show(before);
      rethrow;
    }
    if (!_disposed) await refresh();
  }

  Future<Cached<T>> _fetch() async {
    final included = [..._arrived];
    final json = await _ref
        .read(apiProvider)
        .get(_request.path, query: _request.query);
    final at = clock.now();
    final T value;
    try {
      value = _plan.decode(json);
    } on Object catch (error, stack) {
      // The server speaks a newer language than this version of the app. The earlier
      // answer stays on screen, and tests fail loudly.
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stack,
          library: 'cached read',
          context: ErrorDescription('while reading ${_request.path}'),
        ),
      );
      throw const ApiError(ApiErrorCode.unknown);
    }
    _arrived.removeWhere(included.contains);
    if (!_disposed) await _store.write(_request.key, json, at);
    return Cached(value, at: at);
  }

  Future<Cached<T>?> _saved() async {
    try {
      final entry = await _store.read(_request.key);
      if (entry == null) return null;
      return Cached(_plan.decode(entry.json), at: entry.at);
    } on Object {
      // Written by an older version of the app.
      await _store.remove(_request.key);
      return null;
    }
  }

  void _show(Cached<T> answer) {
    if (_disposed) return;
    _answer = answer;
    _emit(AsyncData(_withUnsent(answer)));
  }

  Cached<T> _withUnsent(Cached<T> answer) {
    final unsent = _plan.unsent;
    if (unsent == null) return answer;
    final items = _unsentItems(unsent.queue);
    _applied = [for (final item in items) item.id];
    return answer.withValue(items.fold(answer.value, unsent.apply));
  }

  List<OutboxItem> _unsentItems(String queue) {
    final arrived = {for (final item in _arrived) item.id};
    return [
      ..._arrived,
      for (final item in _ref.read(outboxProvider).items)
        if (item.queue == queue && item.isWaiting && !arrived.contains(item.id))
          item,
    ];
  }

  /// It is gone or no longer ours: do not go on showing it.
  bool _isFinal(ApiError e) {
    final isFinal = e.isGone || e.code == ApiErrorCode.forbidden;
    if (isFinal) unawaited(_store.remove(_request.key));
    return isFinal;
  }

  void _followServer() {
    final live = _ref.watch(liveProvider);
    final events = live.events.listen(_onEvent);
    final resyncs = live.resyncs.listen((_) => _refreshSoon());
    _ref
      ..onDispose(events.cancel)
      ..onDispose(resyncs.cancel);
    onNetworkBack(_ref, () {
      if (_answer?.problem != null || _state().hasError) _refreshSoon();
    });
  }

  void _followOutbox() {
    final unsent = _plan.unsent;
    if (unsent == null) return;
    final results = _ref.read(outboxProvider).results.listen((result) {
      if (result.item.queue != unsent.queue) return;
      if (result.sent) _arrived.add(result.item);
      _refreshSoon();
    });
    _ref
      ..onDispose(results.cancel)
      ..listen(outboxProvider, (_, _) {
        final answer = _answer;
        if (answer == null) return;
        final now = [for (final item in _unsentItems(unsent.queue)) item.id];
        if (!listEquals(now, _applied)) _show(answer);
      });
  }

  void _onEvent(LiveEvent event) {
    if (!_plan.refreshOn.contains(event.type)) return;
    final family = _request.familyId;
    if (family != null && event.familyId != null && event.familyId != family) {
      return;
    }
    final answer = _answer;
    final patched = answer == null
        ? null
        : _plan.patch?.call(answer.value, event);
    if (patched != null) {
      _show(answer!.withValue(patched));
    } else {
      _refreshSoon();
    }
  }

  /// Several changes in a row are one refresh.
  void _refreshSoon() {
    _soon?.cancel();
    _soon = Timer(const Duration(milliseconds: 200), () {
      if (!_disposed) unawaited(refresh());
    });
  }

  /// Going back to a list a moment later should not start from zero.
  void _keepForAMoment() {
    final link = _ref.keepAlive();
    Timer? timer;
    _ref
      ..onCancel(() => timer = Timer(const Duration(seconds: 45), link.close))
      ..onResume(() => timer?.cancel())
      ..onDispose(() => timer?.cancel());
  }
}
