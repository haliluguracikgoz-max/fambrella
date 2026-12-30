import 'package:fambrella/features/calendar/data/event_writes.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';

import '../../support/app.dart';
import 'calendar_samples.dart';

/// What the calendar shows between writing something and the answer of the server. It
/// has to be the same as what the server will say.
void main() {
  final from = DateTime(2026, 12);
  final to = DateTime(2027, 1, 31);

  OutboxItem write(String method, String path, [Json? body]) => OutboxItem(
    id: 'write',
    queue: calendarQueue,
    method: method,
    path: '$familyPath/events$path',
    body: body,
    createdAt: shotTime,
  );

  List<FamilyEvent> read(List<Json> times) => [
    for (final time in times) FamilyEvent.fromJson(time),
  ];

  /// "30.12. 11:00 Title", all day without a time.
  List<String> told(List<FamilyEvent> events) {
    String two(int number) => '$number'.padLeft(2, '0');
    return [
      for (final event in events)
        [
          '${two(event.start.day)}.${two(event.start.month)}.',
          if (!event.isAllDay)
            '${two(event.start.hour)}:${two(event.start.minute)}',
          event.title,
        ].join(' '),
    ];
  }

  /// Every Saturday from 5 December on, seen until the end of January.
  List<FamilyEvent> saturdays() => read([
    for (var inDays = -25; inDays <= 31; inDays += 7)
      eventJson('ball', 'Antrenman', inDays: inDays, hour: 11, every: 'week'),
  ]);

  List<FamilyEvent> after(List<FamilyEvent> before, OutboxItem item) =>
      withWrite(before, item, from: from, to: to);

  group('something new', () {
    test('stands where it belongs', () {
      final before = read([
        eventJson('a', 'Kahvaltı', hour: 9),
        eventJson('b', 'Film', hour: 20),
      ]);
      final events = after(
        before,
        write('POST', '', eventJson('new', 'Dişçi', hour: 15)),
      );
      expect(told(events), [
        '30.12. 09:00 Kahvaltı',
        '30.12. 15:00 Dişçi',
        '30.12. 20:00 Film',
      ]);
      expect(events[1].isNew, isFalse);

      final mine = eventJson('mine', 'Dişçi', hour: 15)
        ..remove('createdBy')
        ..remove('occurrence');
      expect(after(before, write('POST', '', mine))[1].isNew, isTrue);
    });

    test('comes back in its rhythm until its last day', () {
      final events = after(
        const [],
        write(
          'POST',
          '',
          eventJson(
            'new',
            'Yoga',
            inDays: 1,
            hour: 18,
            every: 'week',
            until: '2027-01-21',
          ),
        ),
      );
      expect(told(events), [
        '31.12. 18:00 Yoga',
        '07.01. 18:00 Yoga',
        '14.01. 18:00 Yoga',
        '21.01. 18:00 Yoga',
      ]);
      expect(
        [for (final event in events) dayToJson(event.day)],
        ['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21'],
      );
    });

    test('is not there in a month in which it does not happen', () {
      expect(
        withWrite(
          const [],
          write('POST', '', eventJson('new', 'Dişçi', hour: 15)),
          from: DateTime(2027, 2),
          to: DateTime(2027, 3, 31),
        ),
        isEmpty,
      );
    });

    test('that began last month and still lasts is there', () {
      final events = withWrite(
        const [],
        write('POST', '', eventJson('new', 'Tatil', inDays: 1, days: 4)),
        from: DateTime(2027),
        to: DateTime(2027, 2, 28),
      );
      expect(told(events), ['31.12. Tatil']);
      expect(events.single.isOn(DateTime(2027, 1, 3)), isTrue);
      expect(events.single.isOn(DateTime(2027, 1, 4)), isFalse);
    });

    test('sent twice is there once', () {
      final item = write('POST', '', eventJson('new', 'Dişçi', hour: 15));
      expect(after(after(const [], item), item), hasLength(1));
    });
  });

  group('changing', () {
    test('one time leaves the others alone', () {
      final events = after(
        saturdays(),
        write('PATCH', '/ball?scope=one&occurrence=2026-12-12', {
          'id': 'request',
          'allDay': false,
          'startsAt': timeToJson(DateTime(2026, 12, 13, 10)),
          'endsAt': timeToJson(DateTime(2026, 12, 13, 12)),
        }),
      );
      expect(told(events).take(4), [
        '05.12. 11:00 Antrenman',
        '13.12. 10:00 Antrenman',
        '19.12. 11:00 Antrenman',
        '26.12. 11:00 Antrenman',
      ]);
      // It keeps its name and its id, so that the next change finds it.
      expect(events[1].day, DateTime(2026, 12, 12));
      expect(events[1].id, 'ball');
    });

    test('this one and the following begins a new series', () {
      final events = after(
        saturdays(),
        write('PATCH', '/ball?scope=following&occurrence=2026-12-26', {
          'id': 'later',
          'allDay': false,
          'startsAt': timeToJson(DateTime(2026, 12, 27, 9)),
          'endsAt': timeToJson(DateTime(2026, 12, 27, 10)),
        }),
      );
      expect(told(events), [
        '05.12. 11:00 Antrenman',
        '12.12. 11:00 Antrenman',
        '19.12. 11:00 Antrenman',
        '27.12. 09:00 Antrenman',
        '03.01. 09:00 Antrenman',
        '10.01. 09:00 Antrenman',
        '17.01. 09:00 Antrenman',
        '24.01. 09:00 Antrenman',
        '31.01. 09:00 Antrenman',
      ]);
      expect([for (final event in events) event.id].toSet(), {'ball', 'later'});
    });

    test('all of them moves the earlier ones, too', () {
      final events = after(
        saturdays(),
        write('PATCH', '/ball?scope=all&occurrence=2026-12-19', {
          'id': 'request',
          'allDay': false,
          'startsAt': timeToJson(DateTime(2026, 12, 18, 16)),
          'endsAt': timeToJson(DateTime(2026, 12, 18, 17)),
        }),
      );
      expect(told(events).take(4), [
        '04.12. 16:00 Antrenman',
        '11.12. 16:00 Antrenman',
        '18.12. 16:00 Antrenman',
        '25.12. 16:00 Antrenman',
      ]);
      expect(events.every((event) => event.id == 'ball'), isTrue);
    });

    test('of words touches no time, not even of a time that was moved', () {
      final before = saturdays();
      final moved = after(
        before,
        write('PATCH', '/ball?scope=one&occurrence=2026-12-12', {
          'id': 'request',
          'allDay': false,
          'startsAt': timeToJson(DateTime(2026, 12, 13, 10)),
          'endsAt': null,
        }),
      );
      final events = after(
        moved,
        write('PATCH', '/ball?scope=all&occurrence=2026-12-26', {
          'id': 'request',
          'title': 'Basketbol',
          'place': 'Caferağa',
        }),
      );
      expect(told(events).take(3), [
        '05.12. 11:00 Basketbol',
        '13.12. 10:00 Basketbol',
        '19.12. 11:00 Basketbol',
      ]);
      expect(events.map((event) => event.place).toSet(), {'Caferağa'});
    });

    test('the rhythm shows the new one from here on', () {
      final events = after(
        saturdays(),
        write('PATCH', '/ball?scope=following&occurrence=2027-01-02', {
          'id': 'later',
          'repeat': {'every': 'none', 'until': null},
        }),
      );
      expect(told(events).skip(3), [
        '26.12. 11:00 Antrenman',
        '02.01. 11:00 Antrenman',
      ]);
    });

    test('something from a month that is not here changes nothing', () {
      final before = read([eventJson('a', 'Kahvaltı', hour: 9)]);
      expect(
        after(
          before,
          write('PATCH', '/unknown?scope=all&occurrence=2027-06-01', {
            'title': 'Neu',
          }),
        ),
        before,
      );
    });

    test('all of them reaches the month that is not the one of the time', () {
      // Changed in March, seen in December.
      final events = after(
        saturdays(),
        write('PATCH', '/ball?scope=all&occurrence=2027-03-06', {
          'id': 'request',
          'title': 'Basketbol',
        }),
      );
      expect(events.map((event) => event.title).toSet(), {'Basketbol'});
    });
  });

  group('deleting', () {
    List<String> left(String scope) => told(
      after(
        saturdays(),
        write('DELETE', '/ball?scope=$scope&occurrence=2026-12-19'),
      ),
    );

    test('one, the following, or all', () {
      expect(left('one'), hasLength(8));
      expect(left('one'), isNot(contains('19.12. 11:00 Antrenman')));
      expect(left('following'), [
        '05.12. 11:00 Antrenman',
        '12.12. 11:00 Antrenman',
      ]);
      expect(left('all'), isEmpty);
    });
  });

  group('an event', () {
    FamilyEvent event({int hour = 20, int? minutes = 60}) =>
        FamilyEvent.fromJson(
          eventJson('party', 'Parti', hour: hour, minutes: minutes),
        );

    test('that ends at midnight is not on the next day', () {
      expect(event(minutes: 240).lastDay, dayIn(0));
      expect(event(minutes: 241).lastDay, dayIn(1));
      expect(event(minutes: null).lastDay, dayIn(0));
    });

    test('is over when it has ended, or begun if nobody knows more', () {
      DateTime at(int hour) => DateTime(2026, 12, 30, hour);
      expect(event().isOver(at(20)), isFalse);
      expect(event().isOver(at(21)), isTrue);
      expect(event(minutes: null).isOver(at(20)), isTrue);
      final holiday = FamilyEvent.fromJson(
        eventJson('holiday', 'Tatil', inDays: -2, days: 3),
      );
      expect(holiday.isOver(at(23)), isFalse);
      expect(holiday.isOver(at(24)), isTrue);
    });

    test('survives the way to the server and back', () {
      final json = eventJson(
        'x',
        'Kontrol',
        inDays: 3,
        hour: 8,
        minute: 45,
        place: 'Moda',
        notes: 'Sonuçları götür',
        who: ['nermin'],
        tellClose: true,
        every: 'month',
        until: '2027-12-02',
      )..remove('timezone');
      expect(FamilyEvent.fromJson(json).toJson(), json);
      final allDay = eventJson('y', 'Tatil', days: 4)..remove('timezone');
      expect(FamilyEvent.fromJson(allDay).toJson(), allDay);
    });
  });
}
