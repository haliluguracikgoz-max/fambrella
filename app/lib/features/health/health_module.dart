import 'package:fambrella/features/health/ui/health_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// The health card: blood group, allergies, emergency contacts.
final healthModule = FeatureModule(
  name: 'health',
  routes: [GoRoute(path: '/health', builder: (_, _) => const HealthScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 50,
      icon: FbIcons.identificationCard,
      label: (l) => l.healthTitle,
      path: '/health',
    ),
  ],
);
