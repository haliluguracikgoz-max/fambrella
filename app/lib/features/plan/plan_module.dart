import 'package:fambrella/features/plan/ui/plan_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// What Fambrella Plus adds, and buying it.
final planModule = FeatureModule(
  name: 'plan',
  routes: [GoRoute(path: Links.plan, builder: (_, _) => const PlanScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.app,
      order: 20,
      icon: FbIcons.sparkle,
      label: (l) => l.planTitle,
      path: Links.plan,
    ),
  ],
);
