import 'dart:async';

import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Sağlık kartın", to read: whoever has said yes to what others have entered sees what
/// it is. Changing it is for the ordinary pages, or for whoever looks after them.
class BigHealth extends ConsumerWidget {
  const BigHealth({super.key});

  Future<void> _agree(BuildContext context, WidgetRef ref, String me) async {
    if (!await ensureHealthConsent(context) || !context.mounted) return;
    await ref.read(healthCardProvider(me).notifier).refresh();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final me = ref.watch(meProvider.select((me) => me?.id));
    final card = me == null ? null : ref.watch(healthCardProvider(me));
    final hasNothing = card?.valueOrNull?.value.isEmpty ?? false;
    return BigPage(
      title: hasNothing ? l10n.healthNothing : l10n.healthMine,
      child: me == null || card == null
          ? const FbSkeletonRows(count: 3, avatar: false)
          : FbData(
              value: card,
              onRetry: () => ref.invalidate(healthCardProvider(me)),
              skeleton: const FbSkeletonRows(count: 3, avatar: false),
              builder: (context, card) => BigScroll(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: FbSpace.item,
                  children: [
                    if (card.asked != null)
                      HealthAskedRow(
                        onTap: () => unawaited(_agree(context, ref, me)),
                      ),
                    _Facts(card),
                    Text(
                      l10n.healthDisclaimer,
                      style: context.type.body.tinted(context.colors.inkSoft),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}

/// In the order of the locked phone.
class _Facts extends StatelessWidget {
  const _Facts(this.card);

  final HealthCard card;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final c = context.colors;
    final t = context.type;
    final facts = <(String, List<String>)>[
      if (card.bloodType case final type?)
        (l10n.healthBlood, [format.bloodGroup(type)]),
      if (card.birthDate case final born?)
        (l10n.healthBirth, [format.fullDate(born)]),
      (l10n.healthAllergy(n: card.allergies.length), card.allergies),
      (l10n.healthCondition(n: card.conditions.length), card.conditions),
      if (card.showsMedicines)
        (l10n.healthMedicines, [for (final one in card.medicines) one.name]),
      (l10n.healthNote, [?card.note]),
      (l10n.healthCall, [...?card.contacts?.map((one) => one.name)]),
    ].where((fact) => fact.$2.isNotEmpty).toList();
    if (facts.isEmpty) return const SizedBox.shrink();
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: FbRadius.cardAll,
        border: Border.all(color: c.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, (label, lines)) in facts.indexed) ...[
            if (i > 0) const FbHairline(indent: FbSpace.margin),
            MergeSemantics(
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: FbSpace.margin,
                  vertical: 14,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: t.body.tinted(c.inkSoft)),
                    for (final line in lines)
                      FbWholeWords(
                        child: Text(format.isolate(line), style: t.title),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
