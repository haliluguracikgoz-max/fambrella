import 'package:fambrella/features/timers/ui/timer_screen.dart';
import 'package:fambrella/features/timers/ui/timers_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "I am back in 30 minutes, otherwise tell my family."
final timersModule = FeatureModule(
  name: 'timers',
  routes: [
    GoRoute(path: '/timers', builder: (_, _) => const TimersScreen()),
    GoRoute(
      path: '/timers/:id',
      builder: (_, state) => TimerScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 10,
      icon: FbIcons.timer,
      label: (l) => l.timersTitle,
      path: '/timers',
    ),
  ],
);
