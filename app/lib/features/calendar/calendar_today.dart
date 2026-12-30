import 'package:clock/clock.dart';
import 'package:fambrella/features/calendar/data/calendar_providers.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/ui/event_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// What the whole family has today. A shared calendar is for knowing that, too.
TodayItems calendarToday(BuildContext context, WidgetRef ref) {
  final today = ref.watch(dayProvider);
  final family = ref.watch(familyNowProvider);
  final events = eventsProvider(monthOf(today));
  return TodayItems.from(
    ref.watch(events),
    (all) => [
      for (final event in eventsOn(all, today))
        TodayItem(
          id: 'event-${event.id}-${dayToJson(event.day)}',
          title: event.title,
          // What began yesterday has no time today.
          at: event.isAllDay || event.firstDay != today ? null : event.start,
          status: event.isOver(clock.now())
              ? TodayStatus.done
              : TodayStatus.open,
          icon: event.kind == EventKind.birthday
              ? FbIcons.cake
              : FbIcons.calendarBlank,
          person: birthdayOf(event, family),
          detail: context.details(event),
          people: [
            for (final member in peopleOf(event, family))
              if (!(family?.isMe(member) ?? false)) member,
          ],
          onTap: () => context.push(eventLink(event)),
        ),
    ],
    refresh: () => ref.read(events.notifier).refresh(),
  );
}
