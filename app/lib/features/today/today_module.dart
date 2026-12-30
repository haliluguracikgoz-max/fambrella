import 'package:fambrella/features/today/ui/today_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "Bugün": one list in the order of the day. The entries come from other features.
final todayModule = FeatureModule(
  name: 'today',
  tab: FeatureTab(
    tab: FbTab.today,
    route: GoRoute(path: Links.today, builder: (_, _) => const TodayScreen()),
  ),
);
