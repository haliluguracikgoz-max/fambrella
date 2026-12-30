import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/domain/health/health_card.dart';
import 'package:fambrella/domain/health/health_providers.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

extension AskedText on AskedWhat {
  /// "Ayşe added a medicine for you"
  String text(L10n l10n, {required String by}) => switch (this) {
    AskedWhat.medicine => l10n.healthAskMedicine(name: by),
    AskedWhat.card => l10n.healthAskCard(name: by),
  };
}

/// On one's own pages, as long as something that somebody else has entered waits for an
/// answer. Nothing at all otherwise.
class HealthAskedRow extends ConsumerWidget {
  const HealthAskedRow({required this.onTap, super.key});

  /// Opens the question.
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asked = ref.watch(healthAskedProvider);
    final by = asked == null ? null : ref.watch(memberProvider(asked.by));
    if (asked == null || by == null) return const SizedBox.shrink();
    final l10n = context.l10n;
    return FbRow(
      leading: MemberAvatar(by, showState: false),
      title: asked.what.text(l10n, by: context.format.isolate(by.name)),
      subtitle: l10n.healthAsked,
      arrow: true,
      onTap: onTap,
    );
  }
}
