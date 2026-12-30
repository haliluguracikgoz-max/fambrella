import 'dart:async';

import 'package:fambrella/features/timers/data/paths.dart';
import 'package:fambrella/features/timers/ui/home_parts.dart';
import 'package:fambrella/features/timers/ui/timer_screen.dart';
import 'package:fambrella/features/timers/ui/timers_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "Eve yürüyorum": whoever does not say "İyiyim" in time has others told.
final timersModule = FeatureModule(
  name: 'timers',
  routes: [
    GoRoute(path: timersPath, builder: (_, _) => const TimersScreen()),
    GoRoute(
      path: '$timersPath/:id',
      builder: (_, state) => TimerScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 10,
      icon: FbIcons.timer,
      label: (l) => l.timersTitle,
      path: timersPath,
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 30,
      icon: FbIcons.timer,
      label: (l) => l.timersShort,
      isVisible: (family, member) =>
          family.isMe(member) && family.active.length > 1,
      onPressed: (context, _, _) => unawaited(context.push(timersPath)),
    ),
  ],
  homeBanners: timerBanners,
  today: const TodaySource(items: timerOfToday),
);
