import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Menü": plain rows in four groups. Every row comes from the module of its feature.
class MenuScreen extends ConsumerWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final entries = [
      for (final module in ref.watch(featureModulesProvider))
        for (final entry in module.menu)
          if (entry.isVisible?.call(ref) ?? true) entry,
    ]..sort((a, b) => a.order.compareTo(b.order));

    String title(MenuGroup group) => switch (group) {
      MenuGroup.family => l10n.coreMenuFamily,
      MenuGroup.safety => l10n.coreMenuSafety,
      MenuGroup.daily => l10n.coreMenuDaily,
      MenuGroup.app => l10n.coreMenuApp,
    };

    return FbPage.root(
      title: l10n.coreTabMenu,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (family != null)
            MemberRow(
              family.me,
              isMe: true,
              subtitle: family.name,
              trailing: const SizedBox.shrink(),
              onTap: () => context.push(Links.member(family.myId)),
            ),
          for (final group in MenuGroup.values)
            if (entries.any((entry) => entry.group == group)) ...[
              const SizedBox(height: FbSpace.x6),
              FbGroup(
                title: title(group),
                children: [
                  for (final entry in entries)
                    if (entry.group == group)
                      FbRow(
                        icon: entry.icon,
                        title: entry.label(l10n),
                        value: entry.value?.call(context, ref),
                        onTap: () => context.push(entry.path),
                      ),
                ],
              ),
            ],
          const SizedBox(height: FbSpace.group),
        ],
      ),
    );
  }
}
