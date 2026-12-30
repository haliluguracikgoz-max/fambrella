import 'package:fambrella/features/calendar/ui/calendar_screen.dart';
import 'package:fambrella/features/calendar/ui/event_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Appointments and birthdays of the family.
final calendarModule = FeatureModule(
  name: 'calendar',
  routes: [
    GoRoute(path: '/calendar', builder: (_, _) => const CalendarScreen()),
    GoRoute(
      path: '/calendar/:id',
      builder: (_, state) => EventScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.daily,
      order: 30,
      icon: FbIcons.calendarBlank,
      label: (l) => l.calendarTitle,
      path: '/calendar',
    ),
  ],
);
