import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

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

/// Who may sound a siren on this phone. Three rows without a page around them.
class SirenAllowChoice extends StatelessWidget {
  const SirenAllowChoice({
    required this.value,
    required this.onChanged,
    super.key,
  });

  final SirenAllowed value;
  final ValueChanged<SirenAllowed>? onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    Widget choice(SirenAllowed allowed, String title, [String? means]) =>
        FbChoiceRow(
          title: title,
          subtitle: means,
          selected: allowed == value,
          onTap: onChanged == null ? null : () => onChanged!(allowed),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        choice(SirenAllowed.family, l10n.onboardingSirenFamily),
        choice(SirenAllowed.close, l10n.onboardingSirenClose),
        choice(
          SirenAllowed.nobody,
          l10n.onboardingSirenNobody,
          l10n.onboardingSirenNobodyMeans,
        ),
      ],
    );
  }
}
