import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The five places of the app: Aile, Mesajlar, SOS, Bugün, Menü.
class AppShell extends ConsumerWidget {
  const AppShell({required this.shell, super.key});

  final StatefulNavigationShell shell;

  /// Those that are not in the middle.
  static const _sides = [FbTab.family, FbTab.messages, FbTab.today, FbTab.menu];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final roots = [
      for (final module in ref.watch(featureModulesProvider)) ?module.tab,
    ];
    final current = FbTab.values[shell.currentIndex];
    final isAlone = roots.any(
      (root) => root.tab == current && (root.isAlone?.call(ref) ?? false),
    );
    int badge(FbTab tab) => roots
        .where((root) => root.tab == tab)
        .fold(0, (sum, root) => sum + (root.badge?.call(ref) ?? 0));
    FbTabItem item(FbTab tab, IconData icon, IconData active, String label) =>
        FbTabItem(
          icon: icon,
          activeIcon: active,
          label: label,
          badge: badge(tab),
        );

    return PopScope(
      // Back leads to the map first, then out of the app.
      canPop: current == FbTab.family,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) shell.goBranch(FbTab.family.index);
      },
      child: Scaffold(
        backgroundColor: context.colors.ground,
        body: shell,
        // Before somebody is inside and in the big-button interface there are no tabs,
        // only the page for emergencies.
        bottomNavigationBar:
            isAlone || ref.watch(stageProvider) != AppStage.ready
            ? null
            : FbTabBar(
                current: current == FbTab.sos ? null : _sides.indexOf(current),
                onSelected: (index) => shell.goBranch(
                  _sides[index].index,
                  // Tapping the current tab again goes to its first page.
                  initialLocation: _sides[index] == current,
                ),
                items: [
                  item(
                    FbTab.family,
                    FbIcons.umbrella,
                    FbIconsFill.umbrella,
                    l10n.coreTabFamily,
                  ),
                  item(
                    FbTab.messages,
                    FbIcons.chatCircle,
                    FbIconsFill.chatCircle,
                    l10n.coreTabMessages,
                  ),
                  item(
                    FbTab.today,
                    FbIcons.sun,
                    FbIconsFill.sun,
                    l10n.coreTabToday,
                  ),
                  item(
                    FbTab.menu,
                    FbIcons.list,
                    FbIconsFill.list,
                    l10n.coreTabMenu,
                  ),
                ],
                center: FbSosTab(
                  isCurrent: current == FbTab.sos,
                  onTap: () => shell.goBranch(FbTab.sos.index),
                  onHeld: () => unawaited(startSos(context, ref)),
                ),
              ),
      ),
    );
  }
}
