import 'package:fambrella/features/sharing/ui/sharing_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Who sees whose location, and for how long.
final sharingModule = FeatureModule(
  name: 'sharing',
  routes: [
    GoRoute(path: Links.sharing, builder: (_, _) => const SharingScreen()),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 20,
      icon: FbIcons.broadcast,
      label: (l) => l.sharingTitle,
      path: Links.sharing,
    ),
  ],
);
