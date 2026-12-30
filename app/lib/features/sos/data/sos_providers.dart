import 'dart:async';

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
final sosAnswersProvider = Provider<SosAnswers>(SosAnswers.new);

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
        body: {'state': state},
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

/// We have said that we are coming, but nobody knows yet, because there is no internet.
final comingUnsentProvider = Provider.autoDispose.family<bool, String>(
  (ref, id) => ref
      .watch(outboxProvider)
      .items
      .any(
        (item) =>
            item.queue == SosAnswers._queue(id) &&
            item.isWaiting &&
            item.body?['state'] == 'coming',
      ),
);
