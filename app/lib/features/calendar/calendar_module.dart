import 'package:fambrella/features/calendar/calendar_today.dart';
import 'package:fambrella/features/calendar/data/calendar_providers.dart';
import 'package:fambrella/features/calendar/data/event_writes.dart';
import 'package:fambrella/features/calendar/ui/calendar_screen.dart';
import 'package:fambrella/features/calendar/ui/event_screen.dart';
import 'package:fambrella/modules/modules.dart';

final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// Appointments and birthdays of the family.
final calendarModule = FeatureModule(
  name: 'calendar',
  routes: [
    GoRoute(path: '/calendar', builder: (_, _) => const CalendarScreen()),
    GoRoute(
      path: '/calendar/new',
      builder: (_, state) => EventScreen.add(
        day: DateTime.tryParse(state.uri.queryParameters['day'] ?? ''),
      ),
    ),
    GoRoute(
      // An event, one time of it, or a day.
      path: '/calendar/:id',
      builder: (_, state) {
        final id = state.pathParameters['id']!;
        return _day.hasMatch(id)
            ? CalendarScreen(day: DateTime.parse(id))
            : EventScreen(parseEventLink(id));
      },
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 40,
      icon: FbIcons.calendarBlank,
      label: (l) => l.calendarTitle,
      path: '/calendar',
    ),
  ],
  today: TodaySource(
    items: calendarToday,
    adds: [
      TodayAdd(
        order: 10,
        icon: FbIcons.calendarBlank,
        label: (l) => l.calendarOne,
        path: '/calendar/new',
      ),
    ],
  ),
  // A change can be refused long after its page was closed.
  overlay: (context, ref) {
    ref.listen(calendarRefusalsProvider, (_, refusal) {
      final error = refusal.valueOrNull;
      if (error != null) showFbToast(context, error.text(context.l10n));
    });
    return null;
  },
);
