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
  });

  /// Made on this phone and sent as `id`, so that the server recognises a repetition.
  final String id;

  /// Items of the same queue are sent in order, for example `chat/<conversation>`.
  final String queue;
  final String method;
  final String path;
  final Json? body;
  final OutboxFile? file;
  final DateTime createdAt;
  final int attempts;

  /// The server refused it for good. Offer to try again or to discard.
  final String? failed;

  bool get isWaiting => failed == null;

  OutboxItem copyWith({
    Json? body,
    int? attempts,
    String? Function()? failed,
    bool withoutFile = false,
  }) => OutboxItem(
    id: id,
    queue: queue,
    method: method,
    path: path,
    createdAt: createdAt,
    body: body ?? this.body,
    file: withoutFile ? null : file,
    attempts: attempts ?? this.attempts,
    failed: failed == null ? this.failed : failed(),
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
  Future<OutboxItem> add({
    required String queue,
    required String method,
    required String path,
    Json? body,
    OutboxFile? file,
    String? id,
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
    );
    await _store.save(item);
    if (_disposed) return item;
    _items.add(item);
    notifyListeners();
    unawaited(_run(queue));
    return item;
  }

  /// Sends a refused item once more.
  Future<void> retry(String id) async {
    final index = _items.indexWhere((item) => item.id == id);
    if (index < 0) return;
    final item = _items[index].copyWith(attempts: 0, failed: () => null);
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

  /// False when the queue has to wait.
  Future<bool> _send(OutboxItem original) async {
    var item = original;
    try {
      final file = item.file;
      if (file != null) {
        final answer = await _api.upload(file.uploadTo, File(file.path));
        final mediaId = (answer! as Json).str('mediaId');
        item = item.copyWith(
          body: _put(item.body ?? const {}, file.into.split('.'), mediaId),
          withoutFile: true,
        );
        // From here on a repetition does not upload the file again.
        await _update(item);
      }
      final answer = await _api.request(
        item.method,
        item.path,
        body: item.body,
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

  static Json _put(Json body, List<String> path, Object value) {
    final key = path.first;
    if (path.length == 1) return {...body, key: value};
    final inner = body[key] is Json ? body[key] as Json : <String, dynamic>{};
    return {...body, key: _put(inner, path.sublist(1), value)};
  }
}
