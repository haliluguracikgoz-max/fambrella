import 'package:fambrella/features/safety/ui/safety_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Inactivity, crash detection and who hears first.
final safetyModule = FeatureModule(
  name: 'safety',
  routes: [GoRoute(path: '/safety', builder: (_, _) => const SafetyScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 20,
      icon: FbIcons.shieldCheck,
      label: (l) => l.safetyTitle,
      path: '/safety',
    ),
  ],
);
