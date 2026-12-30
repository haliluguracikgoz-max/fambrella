import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/sos/data/sos.dart';
import 'package:fambrella/modules/modules.dart';

/// Every emergency that is running now and that we may know of, in all our families,
/// the newest first. Our own silent one is never among them.
final openSosProvider = cachedRead<List<Sos>>(
  request: (_) => const ReadRequest('/me/sos'),
  decode: (json) => readList(json, Sos.fromJson),
  refreshOn: const {'sos.changed'},
);

/// One emergency with the whole way, also when it is over. A link holds only its id,
/// and it may have started in another family than the one on screen.
final sosProvider = cachedReadBy<Sos, String>(
  request: (_, id) => ReadRequest('/me/sos/$id'),
  decode: (json) => Sos.fromJson(json! as Json),
  refreshOn: const {'sos.changed', 'location.updated'},
  patch: (sos, event) {
    if (event.type != 'location.updated') return null;
    final news = MemberLocation.fromJson(event.data);
    return news.memberId == sos.memberId && !news.approximate
        ? sos.movedTo(news.point)
        : sos;
  },
);

/// As which member somebody is in each of their families. By family id.
final myMembershipsProvider = Provider<Map<String, String>>((ref) {
  final session = ref.watch(sessionProvider);
  if (session is! SignedIn) return const {};
  return {
    for (final membership in session.memberships ?? const <Membership>[])
      membership.familyId: membership.memberId,
  };
});

/// The running emergencies of other people.
final othersInDangerProvider = Provider.autoDispose<List<Sos>>((ref) {
  final open = ref.watch(openSosProvider);
  if (open.hasError) return const [];
  final me = ref.watch(myMembershipsProvider).values.toSet();
  return [
    for (final sos in open.valueOrNull?.value ?? const <Sos>[])
      if (sos.isRunning && !me.contains(sos.memberId)) sos,
  ];
});

/// What we tell about somebody else's emergency.
final sosAnswersProvider = Provider<SosAnswers>((ref) {
  final outbox = ref.read(outboxProvider);
  // Refused because it came too late, or because we are no longer asked. There is nothing
  // to try again: whoever still wants to come presses the button.
  void drop(OutboxItem item) {
    if (item.queue.startsWith(SosAnswers._queue(''))) {
      unawaited(outbox.discard(item.id));
    }
  }

  final results = outbox.results.listen((result) {
    if (!result.sent) drop(result.item);
  });
  ref.onDispose(results.cancel);
  outbox.items.where((item) => !item.isWaiting).toList().forEach(drop);
  return SosAnswers(ref);
});

class SosAnswers {
  const SosAnswers(this._ref);

  final Ref _ref;

  static String _queue(String id) => 'sos/$id';

  /// "I have opened it." Nothing on screen depends on it.
  Future<void> seen(Sos sos) => _respond(sos, 'seen');

  /// "Geliyorum". It is still true a minute later, but not after an hour: somebody in
  /// danger would wait for a person who has long been held up. Then it is not sent any
  /// more, and the button is back.
  Future<void> coming(Sos sos) =>
      _respond(sos, 'coming', lasts: const Duration(hours: 1));

  Future<void> _respond(Sos sos, String state, {Duration? lasts}) => _ref
      .read(outboxProvider)
      .add(
        queue: _queue(sos.id),
        method: 'POST',
        path: '/families/${sos.familyId}/sos/${sos.id}/respond',
        body: {'state': state, 'at': timeToJson(clock.now())},
        lasts: lasts,
      );

  /// An admin ends it for somebody they look after. Everybody is told at once, so this
  /// happens now or not at all.
  Future<void> end(Sos sos) => _ref
      .read(apiProvider)
      .sendNow(
        'POST',
        '/families/${sos.familyId}/sos/${sos.id}/end',
        body: {'reason': SosEnd.helped.wire},
      );
}

/// How far our "Geliyorum" has got.
enum ComingNews {
  sending,

  /// There is no way to the server, so the person in danger does not know.
  waiting,

  /// The server has it. Soon the emergency itself says so.
  arrived,
}

/// Null when we have not said it, or when it was not taken.
final comingNewsProvider = NotifierProvider.autoDispose
    .family<OwnComing, ComingNews?, String>(OwnComing.new);

class OwnComing extends AutoDisposeFamilyNotifier<ComingNews?, String> {
  bool _hasArrived = false;

  @override
  ComingNews? build(String id) {
    final results = ref.read(outboxProvider).results.listen((result) {
      if (result.sent && _isOurs(result.item)) _hasArrived = true;
    });
    ref
      ..onDispose(results.cancel)
      ..listen(outboxProvider, (_, _) => state = _now())
      ..listen(networkProvider, (_, _) => state = _now());
    return _now();
  }

  bool _isOurs(OutboxItem item) =>
      item.queue == SosAnswers._queue(arg) && item.body?['state'] == 'coming';

  ComingNews? _now() {
    final item = ref
        .read(outboxProvider)
        .items
        .where((item) => item.isWaiting && _isOurs(item))
        .firstOrNull;
    if (item == null) return _hasArrived ? ComingNews.arrived : null;
    final isOffline = ref.read(networkProvider).valueOrNull == false;
    return isOffline || item.attempts > 0
        ? ComingNews.waiting
        : ComingNews.sending;
  }
}

/// How long after our call for help each of them said that they are coming, on the clock
/// of the server. By member id, for the family that this phone knows best.
final setOffProvider = Provider.autoDispose<Map<String, Duration>>((ref) {
  final me = ref.watch(myMembershipsProvider).values.toSet();
  final open = ref.watch(openSosProvider).valueOrNull?.value ?? const <Sos>[];
  final own = open
      .where((sos) => sos.isRunning && me.contains(sos.memberId))
      .firstOrNull;
  return {
    if (own != null)
      for (final one in own.responses)
        if (one.comingAt case final at?)
          one.memberId: at.difference(own.startedAt),
  };
});
