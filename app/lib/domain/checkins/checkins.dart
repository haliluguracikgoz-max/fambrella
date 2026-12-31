import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/domain/checkins/checkin.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

const _queue = 'checkins';

/// An SOS that begins or ends changes what one may know of a question.
const _refreshOn = {'checkin.changed', 'sos.changed'};

/// What I asked, was asked or was told about in the last seven days, newest first. An
/// "İyiyim" that waits for the internet is already in it.
final checkinsProvider = cachedRead<List<Checkin>>(
  request: (ref) => ReadRequest(
    '${ref.watch(familyPathProvider)}/checkins',
    query: const {'state': 'recent'},
  ),
  decode: (json) => readList(json, Checkin.fromJson),
  refreshOn: _refreshOn,
  unsent: Unsent(
    _queue,
    (questions, item) => [for (final one in questions) _withOk(one, item)],
  ),
);

/// One question, for its page.
final checkinProvider = cachedReadBy<Checkin, String>(
  request: (ref, id) =>
      ReadRequest('${ref.watch(familyPathProvider)}/checkins/$id'),
  decode: (json) => Checkin.fromJson(json! as Json),
  refreshOn: _refreshOn,
  unsent: (_) => const Unsent(_queue, _withOk),
);

Checkin _withOk(Checkin question, OutboxItem item) {
  final said = item.body!;
  final isMeant = said['answer'] == null
      // To the whole family. It answers whatever is open as well.
      ? question.isOpen && question.toId == said['_memberId']
      : item.path.endsWith('/checkins/${question.id}/answer');
  return isMeant
      ? question.withOk(at: said.time('at'), note: said.strOrNull('note'))
      : question;
}

/// The question that waits for an answer of this person, as far as I may know of one.
final openQuestionProvider = Provider.autoDispose.family<Checkin?, String>((
  ref,
  memberId,
) {
  final questions = ref.watch(checkinsProvider);
  return questions.hasError
      ? null
      : questions.valueOrNull?.value.openTo(memberId);
});

/// The question that waits for my answer.
final questionToMeProvider = Provider.autoDispose<Checkin?>((ref) {
  final me = ref.watch(meProvider);
  return me == null ? null : ref.watch(openQuestionProvider(me.id));
});

extension WhoHearsOk on FamilyState {
  /// Whether an "İyiyim" to the whole family rings anywhere. While Fambrella is off on the
  /// phones of everybody else it is only written down, and they see it once they open it.
  bool get hearsOk => others.any(
    (one) => !one.hearsNothing && one.presence?.state != PresenceState.paused,
  );
}

/// Whether an "İyiyim" of mine still waits for the internet.
final okIsWaitingProvider = Provider.autoDispose<bool>(
  (ref) => ref.watch(waitingProvider(_queue)).any((item) => item.isWaiting),
);

/// What one can do: `ref.read(checkinActionsProvider).sayOk()`.
final checkinActionsProvider = Provider(CheckinActions.new);

/// "Nasılsın?" and "Yardım lazım" happen now or visibly not. Only "İyiyim" may wait for
/// the internet.
class CheckinActions {
  CheckinActions(this._ref);

  final Ref _ref;

  /// My last "İyiyim" to the whole family: its item in the outbox, and when.
  (String, DateTime)? _lastOk;

  ApiClient get _api => _ref.read(apiProvider);
  String get _path => _ref.read(familyPathProvider);
  String _of(String id) => '$_path/checkins/$id';

  /// "Nasılsın?" to each of them. Somebody who is asked already gets no second question:
  /// what comes back is the one that is open. Trying again with the same [requestId]
  /// never asks twice.
  Future<List<Checkin>> ask(
    List<String> memberIds, {
    required String requestId,
  }) async {
    final answer = await _api.sendNow(
      'POST',
      '$_path/checkins',
      body: {'id': requestId, 'memberIds': memberIds},
    );
    _reload();
    return readList(answer, Checkin.fromJson);
  }

  /// "İyiyim": the answer to [question], or without one a word to the whole family. It is
  /// on screen at once, and keeps its time when it has to wait for the internet. A few
  /// words may follow within the hour: call it again with a [note].
  ///
  /// True once the server has it, false when it still waits after a moment. Never say
  /// that somebody knows before that. Throws the [ApiError] when the server refuses it at
  /// once: then nobody will hear it.
  Future<bool> sayOk({Checkin? question, String? note}) async {
    final now = clock.now();
    final said = {'note': note, 'at': timeToJson(now)};
    if (question != null) {
      return _send('${_of(question.id)}/answer', {'answer': 'ok', ...said});
    }
    if (_lastOk case (final lastId, final at)) {
      final outbox = _ref.read(outboxProvider);
      final isRefused = outbox.items.any(
        (item) => item.id == lastId && !item.isWaiting,
      );
      if (isRefused) {
        // Nobody has heard that one, so this one takes its place.
        await outbox.discard(lastId);
      } else if (note == null && now.difference(at) < _twice) {
        // Pressed twice: the family has heard it already.
        return !_ref.read(okIsWaitingProvider);
      }
    }
    final id = const Uuid().v4();
    _lastOk = (id, now);
    return _send('$_path/ok', {
      'id': id,
      // Only for `_withOk` above. The server knows it already.
      '_memberId': _ref.read(meProvider)?.id,
      ...said,
    });
  }

  static const _twice = Duration(minutes: 1);

  /// Yesterday's "İyiyim" says nothing about today. The server sees it like that too.
  static const _lasts = Duration(hours: 24);
  static const _moment = Duration(milliseconds: 1500);

  Future<bool> _send(String path, Json body) async {
    final outbox = _ref.read(outboxProvider);
    final id = body['id'] as String? ?? const Uuid().v4();
    final arrived = Completer<bool>();
    final results = outbox.results.listen((result) {
      if (result.item.id != id || arrived.isCompleted) return;
      if (result.error case final error?) {
        arrived.completeError(error);
      } else {
        arrived.complete(true);
      }
    });
    // It may be refused while nobody waits for it here any more.
    arrived.future.ignore();
    try {
      await outbox.add(
        queue: _queue,
        method: 'POST',
        path: path,
        body: body,
        id: id,
        lasts: _lasts,
      );
      if (_ref.read(networkProvider).valueOrNull == false) return false;
      return await arrived.future.timeout(_moment, onTimeout: () => false);
    } finally {
      unawaited(results.cancel());
    }
  }

  /// "Yardım lazım" to this question. Null once the close contacts are alarmed.
  ///
  /// When the server refuses it or says nothing for eight seconds, this phone starts an
  /// SOS by itself and hands back its id: nobody who asks for help may be left with an
  /// error message. Throws only when that is impossible as well. Screens call
  /// `callForHelp` in `modules/emergency.dart`, which opens the right page afterwards.
  Future<String?> callForHelp(String id) async {
    try {
      await _api.sendNow(
        'POST',
        '${_of(id)}/answer',
        body: const {'answer': 'help'},
      );
    } on ApiError {
      return _ref.read(fbAlertProvider).startSos(kind: SosKind.sos);
    }
    _reload(id);
    return null;
  }

  /// "Soruyu geri al".
  Future<void> takeBack(String id) => _change(id, 'cancel');

  /// "Konuştum, iyi".
  Future<void> settle(String id) => _change(id, 'settle');

  Future<void> _change(String id, String what) async {
    await _api.sendNow('POST', '${_of(id)}/$what');
    _reload(id);
  }

  /// The live connection says it as well, but it may be late.
  void _reload([String? id]) {
    if (_ref.exists(checkinsProvider)) {
      unawaited(_ref.read(checkinsProvider.notifier).refresh());
    }
    if (id != null && _ref.exists(checkinProvider(id))) {
      unawaited(_ref.read(checkinProvider(id).notifier).refresh());
    }
  }
}
