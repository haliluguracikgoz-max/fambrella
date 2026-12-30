import 'package:fambrella/features/feed/ui/feed_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// What happened in the family.
final feedModule = FeatureModule(
  name: 'feed',
  routes: [GoRoute(path: '/feed', builder: (_, _) => const FeedScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 50,
      icon: FbIcons.clockCounterClockwise,
      label: (l) => l.feedTitle,
      path: '/feed',
    ),
  ],
);
