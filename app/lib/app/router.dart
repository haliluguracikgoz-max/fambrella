import 'package:fambrella/app/gone_page.dart';
import 'package:fambrella/app/menu_screen.dart';
import 'package:fambrella/app/opening_screen.dart';
import 'package:fambrella/app/shell.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// All addresses of the app: the tabs, and above them the pages of every feature.
final routerProvider = Provider<GoRouter>((ref) {
  final modules = ref.watch(featureModulesProvider);
  final stage = ValueNotifier(ref.read(stageProvider));
  ref.listen(stageProvider, (_, now) => stage.value = now);

  final router = GoRouter(
    initialLocation: Links.home,
    refreshListenable: stage,
    redirect: (_, state) => gate(ref.read(stageProvider), state.uri.path),
    // An address nobody knows, for example from an old notification.
    errorBuilder: (_, _) => const GonePage(),
    routes: [
      GoRoute(path: Links.opening, builder: (_, _) => const OpeningScreen()),
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => AppShell(shell: shell),
        branches: [
          for (final tab in FbTab.values)
            StatefulShellBranch(routes: [_rootOf(tab, modules)]),
        ],
      ),
      for (final module in modules) ...module.routes,
    ],
  );
  ref
    ..onDispose(router.dispose)
    ..onDispose(stage.dispose);
  return router;
});

GoRoute _rootOf(FbTab tab, List<FeatureModule> modules) {
  if (tab == FbTab.menu) {
    return GoRoute(path: Links.menu, builder: (_, _) => const MenuScreen());
  }
  return modules
      .map((module) => module.tab)
      .nonNulls
      .firstWhere((root) => root.tab == tab)
      .route;
}
