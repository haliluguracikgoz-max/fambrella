import 'package:fambrella/features/protection/ui/protection_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Whether this phone can really do its job.
final protectionModule = FeatureModule(
  name: 'protection',
  routes: [
    GoRoute(path: '/protection', builder: (_, _) => const ProtectionScreen()),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 30,
      icon: FbIcons.pulse,
      label: (l) => l.protectionTitle,
      path: '/protection',
    ),
  ],
);
