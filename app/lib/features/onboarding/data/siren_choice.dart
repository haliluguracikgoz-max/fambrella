import 'package:fambrella/modules/modules.dart';

/// Who may sound a siren on this phone, `siren.allow` of the safety settings.
enum SirenAllowed { family, close, nobody }

/// The safety settings of the person who uses this phone, as the server has them. Only
/// `siren` is of interest here, the rest goes back unchanged.
final mySafetyProvider = FutureProvider.autoDispose<Json>((ref) async {
  final path = ref.watch(familyPathProvider);
  final family = await ref.watch(familyProvider.future);
  final answer = await ref
      .watch(apiProvider)
      .get('$path/members/${family.value.myId}/safety');
  return answer! as Json;
});

SirenAllowed sirenAllowedIn(Json safety) => safety.object(
  'siren',
  (siren) =>
      siren.choice('allow', SirenAllowed.values, or: SirenAllowed.family),
);

Future<void> allowSiren(WidgetRef ref, SirenAllowed allowed) async {
  final safety = await ref.read(mySafetyProvider.future);
  if (sirenAllowedIn(safety) == allowed) return;
  final family = await ref.read(familyProvider.future);
  await ref.read(apiProvider).put(
    '${ref.read(familyPathProvider)}/members/${family.value.myId}/safety',
    {
      ...safety,
      'siren': {'allow': allowed.wire},
    },
  );
}
