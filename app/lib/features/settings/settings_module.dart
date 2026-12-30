import 'package:fambrella/features/settings/ui/settings_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Language, appearance, account.
final settingsModule = FeatureModule(
  name: 'settings',
  routes: [
    GoRoute(path: Links.settings, builder: (_, _) => const SettingsScreen()),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.app,
      order: 20,
      icon: FbIcons.gearSix,
      label: (l) => l.settingsTitle,
      path: Links.settings,
    ),
  ],
);
