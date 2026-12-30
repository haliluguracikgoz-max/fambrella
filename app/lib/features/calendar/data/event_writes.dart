import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:uuid/uuid.dart';

/// A change of an event has to follow the event.
const calendarQueue = 'calendar';

/// Which times of something that repeats a change is about.
enum Scope { one, following, all }

/// Everything from the day [from] to the day [to], as it will be when [write] has
/// arrived. The rhythm is worked out like on the server. Only a single time that was
/// changed before follows its series until the answer is here.
List<FamilyEvent> withWrite(
  List<FamilyEvent> events,
  OutboxItem write, {
  required DateTime from,
  required DateTime to,
}) {
  final address = Uri.parse(write.path);
  final id = address.pathSegments.last;
  final scope = parseChoice(
    address.queryParameters['scope'],
    Scope.values,
    or: Scope.all,
  );
  final body = write.body ?? const {};

  List<FamilyEvent> series(FamilyEvent event, {DateTime? since}) {
    final until = event.until;
    // What lasts for several days can have begun before.
    final first = addDays(from, -daysBetween(event.firstDay, event.lastDay));
    return [
      for (final day in daysOf(
        event.every,
        event.firstDay,
        from: since != null && since.isAfter(first) ? since : first,
        to: until != null && until.isBefore(to) ? until : to,
      ))
        event.on(day),
    ];
  }

  if (write.method == 'POST') {
    final event = FamilyEvent.fromJson(body);
    return _sorted([
      ...events.where((other) => other.id != event.id),
      ...series(event, since: event.firstDay),
    ]);
  }

  final known = events.where((event) => event.id == id);
  final seen = _seen(known, address.queryParameters['occurrence']);
  if (seen == null) return events;
  final isMeant = switch (scope) {
    Scope.one => (FamilyEvent event) => event.id == id && event.day == seen.day,
    Scope.following =>
      (FamilyEvent event) => event.id == id && !event.day.isBefore(seen.day),
    Scope.all => (FamilyEvent event) => event.id == id,
  };
  final others = events.whereNot(isMeant);
  if (write.method == 'DELETE') return [...others];

  final isAboutTime = const [
    'allDay',
    'startsAt',
    'endsAt',
    'repeat',
  ].any(body.containsKey);
  if (scope == Scope.one || !isAboutTime) {
    return _sorted([
      ...others,
      for (final event in events.where(isMeant))
        FamilyEvent.fromJson({
          ...event.toJson(),
          ...body,
          // With `one` and `all` the id of the body belongs to the request.
          if (scope != Scope.following) 'id': id,
        }),
    ]);
  }

  final changed = FamilyEvent.fromJson(
    {...seen.toJson(), ...body, if (scope != Scope.following) 'id': id}
      ..remove('occurrence'),
  );
  final since = scope == Scope.following
      ? changed.firstDay
      // Where it began before, moved along.
      : addDays(
          known.map((event) => event.day).min,
          daysBetween(seen.day, changed.firstDay),
        );
  return _sorted([...others, ...series(changed, since: since)]);
}

/// The time that the person looked at, also when it lies in another month.
FamilyEvent? _seen(Iterable<FamilyEvent> known, String? occurrence) {
  if (known.isEmpty || occurrence == null) return null;
  final day = DateTime.parse(occurrence);
  return known.firstWhereOrNull((event) => event.day == day) ??
      known.first.on(day);
}

/// As one reads it: day by day, first what lasts all day.
List<FamilyEvent> _sorted(List<FamilyEvent> events) => events.sorted((a, b) {
  final byDay = a.firstDay.compareTo(b.firstDay);
  if (byDay != 0) return byDay;
  if (a.isAllDay != b.isAllDay) return a.isAllDay ? -1 : 1;
  final byTime = a.start.compareTo(b.start);
  return byTime != 0 ? byTime : a.title.compareTo(b.title);
});

/// Every change of the calendar goes through the outbox, so it works without internet.
final calendarWriterProvider = Provider(CalendarWriter.new);

class CalendarWriter {
  const CalendarWriter(this._ref);

  final Ref _ref;

  Future<void> add(Json fields) =>
      _write('POST', '', {'id': const Uuid().v4(), ...fields});

  Future<void> change(FamilyEvent event, Json fields, Scope scope) => _write(
    'PATCH',
    _address(event, scope),
    // Sent twice, it is still one change.
    {'id': const Uuid().v4(), ...fields},
  );

  Future<void> remove(FamilyEvent event, Scope scope) =>
      _write('DELETE', _address(event, scope));

  String _address(FamilyEvent event, Scope scope) =>
      '/${event.id}?scope=${scope.wire}&occurrence=${dayToJson(event.day)}';

  Future<void> _write(String method, String path, [Json? body]) => _ref
      .read(outboxProvider)
      .add(
        queue: calendarQueue,
        method: method,
        path: '${_ref.read(familyPathProvider)}/events$path',
        body: body,
      );
}

/// What the server did not take, for example because the event is deleted. It will not
/// be taken later either, so it does not have to wait any more.
final calendarRefusalsProvider = StreamProvider<ApiError>((ref) {
  final outbox = ref.watch(outboxProvider.notifier);
  return outbox.results
      .where((result) => result.item.queue == calendarQueue && !result.sent)
      .map((result) {
        unawaited(outbox.discard(result.item.id));
        return result.error!;
      });
});
