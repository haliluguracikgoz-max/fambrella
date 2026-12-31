import 'dart:async';

import 'package:fambrella/app/gone_page.dart';
import 'package:fambrella/app/menu_screen.dart';
import 'package:fambrella/app/opening_screen.dart';
import 'package:fambrella/app/shell.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// All addresses of the app: the tabs, and above them the pages of every feature.
final routerProvider = Provider<GoRouter>((ref) {
  final modules = ref.watch(featureModulesProvider);
  final zone = ref.watch(appZoneProvider);
  final stage = ValueNotifier(ref.read(stageProvider));

  final router = GoRouter(
    initialLocation: Links.home,
    // Any app on this phone may start ours and name a first page to Flutter. Some of ours
    // do something the moment they open, `Links.askEverybody` for example.
    overridePlatformDefaultLocation: true,
    refreshListenable: stage,
    redirect: (_, state) =>
        zone.run(() => gate(ref.read(stageProvider), state.uri.path)),
    // An address nobody knows, for example from an old notification.
    errorBuilder: (_, _) => const GonePage(),
    routes: [
      GoRoute(path: Links.opening, builder: (_, _) => const OpeningScreen()),
      StatefulShellRoute.indexedStack(
        // After the first minutes home appears softly below the umbrella that is already
        // there.
        pageBuilder: (_, state, shell) => CustomTransitionPage(
          key: state.pageKey,
          transitionDuration: FbMotion.fast,
          transitionsBuilder: (_, animation, _, child) =>
              FadeTransition(opacity: animation, child: child),
          child: AppShell(shell: shell),
        ),
        branches: [
          for (final tab in FbTab.values)
            StatefulShellBranch(routes: [_rootOf(tab, modules)]),
        ],
      ),
      for (final module in modules) ...module.routes,
    ],
  );
  // Nobody is taken away from an emergency because the licence or the sign-in ends, least
  // of all from a silent one. What lies below its page is looked at when they leave it.
  var isOver = false;
  void look() {
    if (isOver || isEmergencyPage(_pathOf(router))) return;
    stage.value = ref.read(stageProvider);
  }

  // Android's back tells the router only with the next frame which page it has left. Asked
  // before that, the router would open the emergency again.
  void lookSoon() => scheduleMicrotask(() {
    if (isOver || stage.value == ref.read(stageProvider)) return;
    final pages = router.routerDelegate.currentConfiguration;
    if (pages.isEmpty || isEmergencyPage(_pathOf(router))) return;
    router.restore(pages);
    look();
  });
  ref.listen(stageProvider, (_, _) => look());
  router.routerDelegate.addListener(lookSoon);
  ref.onDispose(() {
    isOver = true;
    router.dispose();
    stage.dispose();
  });
  return router;
});

/// The page on top, for what lies above all pages. Empty before the first one is there.
final pathProvider = NotifierProvider<CurrentPath, String>(CurrentPath.new);

class CurrentPath extends Notifier<String> {
  @override
  String build() {
    final router = ref.watch(routerProvider);
    var isOver = false;
    // The first page is found while the app is being drawn, when nothing may change.
    void look() => scheduleMicrotask(() {
      if (!isOver) state = _pathOf(router);
    });
    router.routerDelegate.addListener(look);
    ref.onDispose(() {
      isOver = true;
      router.routerDelegate.removeListener(look);
    });
    return _pathOf(router);
  }
}

String _pathOf(GoRouter router) =>
    router.routerDelegate.currentConfiguration.isEmpty
    ? ''
    : router.state.uri.path;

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
