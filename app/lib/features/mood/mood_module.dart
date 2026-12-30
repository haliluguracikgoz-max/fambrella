import 'package:fambrella/features/mood/ui/mood_refused.dart';
import 'package:fambrella/features/mood/ui/mood_screen.dart';
import 'package:fambrella/features/mood/ui/mood_today.dart';
import 'package:fambrella/modules/modules.dart';

/// One of five faces a day, visible to the family. "Bugün" and every mood in "Akış"
/// lead to the week, so the menu has no row for it. This feature is also the
/// example that `app/README.md` walks through.
final moodModule = FeatureModule(
  name: 'mood',
  routes: [GoRoute(path: Links.mood, builder: (_, _) => const MoodScreen())],
  today: TodaySource(order: 90, footer: (_, _) => const MoodToday()),
  overlay: tellRefusedMoods,
);
