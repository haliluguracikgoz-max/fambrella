import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Everything that can be set for one person, collected from all features.
class MemberSettingsScreen extends ConsumerWidget {
  const MemberSettingsScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final name = ref.watch(memberProvider(id))?.firstName;
    return FbPage(
      title: name == null
          ? l10n.familySettings
          : l10n.familySettingsTitle(name: name),
      body: FbData(
        value: ref.watch(familyProvider),
        onRetry: ref.read(familyProvider.notifier).refresh,
        builder: (context, family) {
          final member = family.member(id);
          if (member == null) return const FbGone();
          return PersonSettingRows(family: family, member: member);
        },
      ),
    );
  }
}
