import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/features/mood/ui/mood_screen.dart';
import 'package:fambrella/features/mood/ui/mood_today.dart';
import 'package:fambrella/modules/modules.dart';

/// One of five faces a day, visible to the family. This feature is also the example
/// that `app/README.md` walks through.
final moodModule = FeatureModule(
  name: 'mood',
  routes: [GoRoute(path: Links.mood, builder: (_, _) => const MoodScreen())],
  menu: [
    MenuEntry(
      group: MenuGroup.daily,
      order: 50,
      icon: FbIcons.smiley,
      label: (l) => l.moodTitle,
      path: Links.mood,
    ),
  ],
  today: TodaySource(order: 90, footer: (_, _) => const MoodToday()),
  onStart: (ref) async => ref.read(refusedMoodsProvider),
);
