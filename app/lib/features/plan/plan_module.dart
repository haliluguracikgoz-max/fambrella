import 'package:fambrella/features/plan/ui/plan_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// What Fambrella Plus adds, and buying it.
final planModule = FeatureModule(
  name: 'plan',
  routes: [GoRoute(path: '/plan', builder: (_, _) => const PlanScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.app,
      order: 10,
      icon: FbIcons.star,
      label: (l) => l.planTitle,
      path: '/plan',
    ),
  ],
);
