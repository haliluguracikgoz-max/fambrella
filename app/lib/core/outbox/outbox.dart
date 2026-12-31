import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/outbox/outbox_store.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

/// A file that has to be uploaded before the write itself, like a voice message.
@immutable
class OutboxFile {
  const OutboxFile({
    required this.path,
    required this.uploadTo,
    required this.into,
  });

  factory OutboxFile.fromJson(Json json) => OutboxFile(
    path: json.str('path'),
    uploadTo: json.str('uploadTo'),
    into: json.str('into'),
  );

  /// On this phone.
  final String path;

  /// Where it goes: `/families/<id>/media`.
  final String uploadTo;

  /// Where the `mediaId` from the answer belongs in the body: `voice.mediaId`.
  final String into;

  Json toJson() => {'path': path, 'uploadTo': uploadTo, 'into': into};
}

/// One write that must not be lost.
@immutable
class OutboxItem {
  const OutboxItem({
    required this.id,
    required this.queue,
    required this.method,
    required this.path,
    required this.createdAt,
    this.body,
    this.file,
    this.attempts = 0,
    this.failed,
    this.lasts,
    this.asksWhenLate = false,
  });

  /// Made on this phone and sent as `id`, so that the server recognises a repetition.
  final String id;

  /// Items of the same queue are sent in order, for example `chat/<conversation>`.
  final String queue;
  final String method;
  final String path;
  final Json? body;
  final OutboxFile? file;

  /// When it was said. Sent once more by the person, it is said anew.
  final DateTime createdAt;
  final int attempts;

  /// The server refused it for good, or it is too late. Offer to try again or to discard.
  final String? failed;

  /// For how long it is still true, see [Outbox.add].
  final Duration? lasts;
  final bool asksWhenLate;

  bool get isWaiting => failed == null;

  bool isLate(DateTime now) =>
      lasts != null && now.difference(createdAt) >= lasts!;

  OutboxItem copyWith({
    Json? body,
    int? attempts,
    String? Function()? failed,
    DateTime? createdAt,
  }) => OutboxItem(
    id: id,
    queue: queue,
    method: method,
    path: path,
    createdAt: createdAt ?? this.createdAt,
    body: body ?? this.body,
    file: file,
    attempts: attempts ?? this.attempts,
    failed: failed == null ? this.failed : failed(),
    lasts: lasts,
    asksWhenLate: asksWhenLate,
  );
}

/// What became of an item.
@immutable
class OutboxResult {
  const OutboxResult(this.item, {this.answer, this.error});

  final OutboxItem item;

  /// The decoded answer when it arrived.
  final Object? answer;

  /// Why the server refused it.
  final ApiError? error;

  bool get sent => error == null;
}

/// Writes that survive a restart and wait for the internet: messages, doses, "İyiyim",
/// list items.
///
/// The screen shows the change at once and lists [items] of its queue as waiting.
class Outbox extends ChangeNotifier {
  Outbox({required OutboxStore store, required ApiClient api, Random? random})
    : _store = store,
      _api = api,
      _random = random ?? Random();

  final OutboxStore _store;
  final ApiClient _api;
  final Random _random;
  final _items = <OutboxItem>[];
  final _busy = <String>{};
  final _retries = <String, Timer>{};
  final _results = StreamController<OutboxResult>.broadcast(sync: true);
  bool _disposed = false;

  static const _steps = [2, 5, 15, 30, 60, 120];

  /// Everything that has not reached the server, oldest first.
  List<OutboxItem> get items => List.unmodifiable(_items);

  /// What became of every item. A sent one is reported just before it leaves [items].
  Stream<OutboxResult> get results => _results.stream;

  /// Reads what was left from the last time and starts sending.
  Future<void> load() async {
    final saved = await _store.all();
    if (_disposed) return;
    final known = {for (final item in _items) item.id};
    _items.insertAll(0, saved.where((item) => !known.contains(item.id)));
    notifyListeners();
    kick();
  }

  /// What must never wait for the internet, see `ApiClient.sendNow`.
  static bool isForNow(String method, String path, Json? body) =>
      method == 'POST' &&
      (RegExp(r'/(checkins|sirens|timers|trips)$').hasMatch(path) ||
          body?['answer'] == 'help');

  /// Saves the write and sends it as soon as possible. Returns when it is safe on
  /// this phone, not when it was sent.
  ///
  /// It may wait for weeks: without internet, or until somebody has a licence again. What
  /// says how things are now needs [lasts], after which it is not sent any more. Then it
  /// goes away without a word, or with [asksWhenLate] stays as [OutboxItem.failed] until
  /// the person decides. Leave it out where the server knows what is over, or where it
  /// stays true, like an item of a list.
  ///
  /// Keys of [body] that begin with `_` are notes for this app and are never sent.
  Future<OutboxItem> add({
    required String queue,
    required String method,
    required String path,
    Json? body,
    OutboxFile? file,
    String? id,
    Duration? lasts,
    bool asksWhenLate = false,
  }) async {
    assert(!isForNow(method, path, body), 'Use ApiClient.sendNow for $path');
    final itemId = id ?? body?['id'] as String? ?? const Uuid().v4();
    final item = OutboxItem(
      id: itemId,
      queue: queue,
      method: method,
      path: path,
      body: body,
      file: file,
      createdAt: clock.now(),
      lasts: lasts,
      asksWhenLate: asksWhenLate,
    );
    await _store.save(item);
    if (_disposed) return item;
    _items.add(item);
    notifyListeners();
    unawaited(_run(queue));
    return item;
  }

  /// Sends an item once more that was refused or is too late. Its file as well: the
  /// server lets go of one that nothing has come for.
  Future<void> retry(String id) async {
    final index = _items.indexWhere((item) => item.id == id);
    if (index < 0) return;
    final old = _items[index];
    final file = old.file;
    final hasFile = file != null && File(file.path).existsSync();
    final item = old.copyWith(
      body: hasFile
          ? _put(old.body ?? const {}, file.into.split('.'), null)
          : null,
      attempts: 0,
      failed: () => null,
      createdAt: clock.now(),
    );
    await _update(item);
    unawaited(_run(item.queue));
  }

  /// Gives up on an item.
  Future<void> discard(String id) => _remove(id);

  /// The internet may be back: do not wait for the next planned try.
  void kick() {
    _cancelRetries();
    for (final queue in {for (final item in _items) item.queue}) {
      unawaited(_run(queue));
    }
  }

  Future<void> clear() async {
    _cancelRetries();
    _items.clear();
    await _store.clear();
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _cancelRetries();
    _results.close();
    super.dispose();
  }

  void _cancelRetries() {
    for (final timer in _retries.values) {
      timer.cancel();
    }
    _retries.clear();
  }

  Future<void> _run(String queue) async {
    if (!_busy.add(queue)) return;
    _retries.remove(queue)?.cancel();
    try {
      while (!_disposed) {
        await _dropLate(queue);
        final index = _items.indexWhere(
          (item) => item.queue == queue && item.isWaiting,
        );
        if (index < 0) return;
        if (!await _send(_items[index])) return;
      }
    } finally {
      _busy.remove(queue);
    }
  }

  Future<void> _dropLate(String queue) async {
    final now = clock.now();
    final late = _items.where(
      (item) => item.queue == queue && item.isWaiting && item.isLate(now),
    );
    for (final item in late.toList()) {
      if (item.asksWhenLate) {
        await _refuse(item, const ApiError(ApiErrorCode.gone));
      } else {
        await _remove(item.id);
      }
    }
  }

  /// False when the queue has to wait.
  Future<bool> _send(OutboxItem original) async {
    var item = original;
    try {
      final file = item.file;
      // A repetition does not upload the file again.
      if (file != null && _at(item.body, file.into.split('.')) == null) {
        final answer = await _api.upload(file.uploadTo, File(file.path));
        final mediaId = (answer! as Json).str('mediaId');
        item = item.copyWith(
          body: _put(item.body ?? const {}, file.into.split('.'), mediaId),
        );
        await _update(item);
      }
      final answer = await _api.request(
        item.method,
        item.path,
        body: _toSend(item.body),
      );
      if (!_disposed) _results.add(OutboxResult(item, answer: answer));
      await _remove(item.id);
      return true;
    } on ApiError catch (e) {
      // Signed in again, or with a licence again, it is taken as it was written.
      const later = {ApiErrorCode.unauthorized, ApiErrorCode.licenceRequired};
      if (e.isTemporary || later.contains(e.code)) {
        await _update(item.copyWith(attempts: item.attempts + 1));
        _plan(item, e.retryAfter);
        return false;
      }
      await _refuse(item, e);
      return true;
    } on Object {
      // The recording is gone or the answer makes no sense: trying again on our own
      // would not help, but the writes behind it must not be held up.
      await _refuse(item, const ApiError(ApiErrorCode.unknown));
      return true;
    }
  }

  Future<void> _refuse(OutboxItem item, ApiError error) async {
    await _update(
      item.copyWith(failed: () => error.message ?? error.code.name),
    );
    if (!_disposed) _results.add(OutboxResult(item, error: error));
  }

  void _plan(OutboxItem item, Duration? atLeast) {
    if (_disposed) return;
    final base = _steps[min(item.attempts, _steps.length - 1)] * 1000;
    var delay = Duration(milliseconds: base + _random.nextInt(base ~/ 4 + 1));
    if (atLeast != null && atLeast > delay) delay = atLeast;
    _retries[item.queue]?.cancel();
    _retries[item.queue] = Timer(delay, () => unawaited(_run(item.queue)));
  }

  Future<void> _update(OutboxItem item) async {
    final index = _items.indexWhere((i) => i.id == item.id);
    if (index < 0) return;
    _items[index] = item;
    await _store.save(item);
    if (!_disposed) notifyListeners();
  }

  Future<void> _remove(String id) async {
    _items.removeWhere((item) => item.id == id);
    await _store.remove(id);
    if (!_disposed) notifyListeners();
  }

  static Json? _toSend(Json? body) {
    if (body == null || !body.keys.any((key) => key.startsWith('_'))) {
      return body;
    }
    final rest = {
      for (final MapEntry(:key, :value) in body.entries)
        if (!key.startsWith('_')) key: value,
    };
    return rest.isEmpty ? null : rest;
  }

  static Object? _at(Object? body, List<String> path) =>
      path.fold(body, (inside, key) => inside is Json ? inside[key] : null);

  static Json _put(Json body, List<String> path, Object? value) {
    final key = path.first;
    if (path.length == 1) return {...body, key: value};
    final inner = body[key] is Json ? body[key] as Json : <String, dynamic>{};
    return {...body, key: _put(inner, path.sublist(1), value)};
  }
}
