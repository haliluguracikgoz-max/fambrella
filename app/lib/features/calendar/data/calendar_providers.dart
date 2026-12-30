import 'package:collection/collection.dart';
import 'package:fambrella/features/calendar/data/event_writes.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';

/// What the family has in the month that begins on the given day, and in the 31 days
/// after it, because below a month one reads on. What this phone could not send yet is
/// already in it.
final eventsProvider = cachedReadBy<List<FamilyEvent>, DateTime>(
  request: (ref, month) => ReadRequest(
    '${ref.watch(familyPathProvider)}/events',
    query: {'from': dayToJson(month), 'to': dayToJson(_endOf(month))},
  ),
  decode: (json) => readList(json, FamilyEvent.fromJson),
  refreshOn: const {'calendar.changed'},
  unsent: (month) => Unsent(
    calendarQueue,
    (events, write) => withWrite(events, write, from: month, to: _endOf(month)),
  ),
);

DateTime monthOf(DateTime day) => DateTime(day.year, day.month);
DateTime _endOf(DateTime month) => DateTime(month.year, month.month + 1, 31);

/// What a link leads to: one time of an event, or the next one when it has no [day].
typedef EventLink = ({String id, DateTime? day});

/// `<event>` or `<event>_<day>`, see `docs/api/device.md`, "Links".
EventLink parseEventLink(String text) => switch (text.split('_')) {
  [final id, final day] => (id: id, day: DateTime.tryParse(day)),
  _ => (id: text, day: null),
};

String eventLink(FamilyEvent event) =>
    Links.event('${event.id}_${dayToJson(event.day)}');

/// One event. It is taken from its month, which knows what this phone has just changed;
/// the server is asked alone for what the month does not have.
final eventProvider = Provider.autoDispose
    .family<AsyncValue<Cached<FamilyEvent>>, EventLink>((ref, link) {
      AsyncValue<Cached<FamilyEvent>>? inMonth(DateTime day) {
        final month = ref.watch(eventsProvider(monthOf(day))).valueOrNull;
        final event = month?.value.firstWhereOrNull(
          (event) => event.id == link.id && event.day == day,
        );
        return event == null
            ? null
            : AsyncData(Cached(event, at: month!.at, problem: month.problem));
      }

      final day = link.day;
      if (day != null) {
        final event = inMonth(day);
        if (event != null) return event;
      }
      final answer = ref.watch(_aloneProvider(link));
      final found = answer.hasError ? null : answer.valueOrNull?.value;
      return (day == null && found != null ? inMonth(found.day) : null) ??
          answer;
    });

final _aloneProvider = cachedReadBy<FamilyEvent, EventLink>(
  request: (ref, link) => ReadRequest(
    '${ref.watch(familyPathProvider)}/events/${link.id}',
    query: {'occurrence': link.day == null ? 'next' : dayToJson(link.day!)},
  ),
  decode: (json) => FamilyEvent.fromJson(json! as Json),
  refreshOn: const {'calendar.changed'},
);

/// Whoever made it or takes part, who manages the family, and caregivers.
bool mayChange(FamilyEvent event, Member me) =>
    event.isNew ||
    event.createdBy == me.id ||
    event.memberIds.contains(me.id) ||
    me.role.managesFamily ||
    me.role == Role.caregiver;

/// What happens on [day], also what began before and still lasts.
List<FamilyEvent> eventsOn(List<FamilyEvent> events, DateTime day) => [
  for (final event in events)
    if (event.isOn(day)) event,
];

/// The days after [day] on which something begins, with what begins there.
Map<DateTime, List<FamilyEvent>> eventsAfter(
  List<FamilyEvent> events,
  DateTime day, {
  required DateTime until,
}) => groupBy(
  events.where(
    (event) => event.firstDay.isAfter(day) && !event.firstDay.isAfter(until),
  ),
  (event) => event.firstDay,
);

/// The last day of which this month knows something.
DateTime lastDayKnownTo(DateTime month, DateTime day) {
  final wanted = addDays(day, 31);
  final end = _endOf(month);
  return wanted.isBefore(end) ? wanted : end;
}
