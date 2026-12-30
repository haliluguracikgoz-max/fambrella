import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/domain/health/health_card.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The card of one member, as whoever looks may read it.
final healthCardProvider = cachedReadBy<HealthCard, String>(
  request: (ref, memberId) => ReadRequest(_path(ref.watch, memberId)),
  decode: (json) => HealthCard.fromJson(json! as Json),
  refreshOn: const {'health.changed', 'med.changed', 'member.changed'},
);

/// Changes something on the card of [memberId]. It shows at once, and goes back when the
/// server says no.
Future<void> changeHealthCard(
  WidgetRef ref,
  String memberId,
  HealthCard Function(HealthCard card) change,
) {
  final api = ref.read(apiProvider);
  final path = _path(ref.read, memberId);
  return ref.read(healthCardProvider(memberId).notifier).change(change, () async {
    // The whole card is sent, so it starts from the newest one: somebody else may have
    // written something on it since.
    final now = HealthCard.fromJson(await api.get(path) as Json);
    await api.put(path, change(now).toJson());
  });
}

/// Somebody has entered something for me, and it waits for my answer.
final healthAskedProvider = Provider.autoDispose<Asked?>((ref) {
  final me = ref.watch(meProvider.select((me) => me?.id));
  final hasAnswered = ref.watch(
    userProvider.select(
      (user) => user == null || user.agreesTo(ConsentKind.health),
    ),
  );
  if (me == null || hasAnswered) return null;
  return ref.watch(healthCardProvider(me)).valueOrNull?.value.asked;
});

String _path(T Function<T>(ProviderListenable<T>) read, String memberId) =>
    '${read(familyPathProvider)}/members/$memberId/health-card';
