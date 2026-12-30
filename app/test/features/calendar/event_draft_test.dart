import 'package:fambrella/features/calendar/data/event_draft.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:flutter/material.dart';

import '../../support/app.dart';
import 'calendar_samples.dart';

void main() {
  FbFormat.prepare();
  final family = FamilyState.fromJson(familyJson());

  EventDraft fresh({DateTime? now, DateTime? day}) => EventDraft.fresh(
    now: now ?? shotTime,
    birthdays: BirthdayWords(family),
    day: day,
  );
  EventDraft of(Json time) => EventDraft.of(FamilyEvent.fromJson(time));

  group('a new appointment', () {
    test('needs only a title', () {
      final draft = fresh();
      expect(draft.isTouched, isFalse);
      draft.title = ' Dişçi ';
      expect(draft.canBeSaved, isTrue);
      expect(draft.fields, {
        'title': 'Dişçi',
        'kind': 'appointment',
        'allDay': false,
        'startsAt': timeToJson(DateTime(2026, 12, 30, 10)),
        'endsAt': timeToJson(DateTime(2026, 12, 30, 11)),
        'place': null,
        'notes': null,
        'memberIds': ['ayse'],
        'remindMin': [1440, 60],
        'tellClose': false,
        'repeat': {'every': 'none', 'until': null},
      });
    });

    test('begins at the next full hour, but nobody plans the night', () {
      String when(DateTime now, [DateTime? day]) {
        final start = fresh(now: now, day: day).start;
        return '${dayToJson(start)} ${start.hour}:${start.minute}';
      }

      expect(when(DateTime(2026, 12, 30, 9, 41)), '2026-12-30 10:0');
      expect(when(DateTime(2026, 12, 30, 20, 5)), '2026-12-30 21:0');
      expect(when(DateTime(2026, 12, 30, 22, 15)), '2026-12-31 9:0');
      expect(when(DateTime(2026, 12, 31, 23, 59)), '2027-01-01 9:0');
      expect(when(DateTime(2026, 12, 30, 2)), '2026-12-30 9:0');

      // In the calendar today is chosen from the beginning.
      final today = DateTime(2026, 12, 30);
      expect(when(DateTime(2026, 12, 30, 22, 15), today), '2026-12-31 9:0');
      final summer = DateTime(2027, 7, 4);
      expect(when(DateTime(2026, 12, 30, 9, 41), summer), '2027-07-04 10:0');
      expect(when(DateTime(2026, 12, 30, 23, 41), summer), '2027-07-04 9:0');
    });

    test('takes all day, several days, or as long as nobody has said', () {
      final draft = fresh()
        ..title = 'Tatil'
        ..isAllDay = true
        ..days = 3;
      expect(draft.fields, containsPair('startsAt', '2026-12-30'));
      expect(draft.fields, containsPair('endsAt', '2027-01-01'));
      expect(draft.fields, containsPair('remindMin', [1440, 0]));

      draft
        ..isAllDay = false
        ..length = null;
      expect(draft.fields, containsPair('endsAt', null));
    });

    test('of a party that goes on after midnight ends the next day', () {
      final draft = fresh()
        ..title = 'Parti'
        ..time = const TimeOfDay(hour: 21, minute: 0)
        ..length = const Duration(hours: 5);
      expect(draft.end, DateTime(2026, 12, 31, 2));
    });

    test('that does not repeat has no last day', () {
      final draft = fresh()
        ..title = 'Yoga'
        ..every = Every.week
        ..until = DateTime(2027, 6, 30);
      expect(draft.fields['repeat'], {'every': 'week', 'until': '2027-06-30'});
      draft.every = Every.none;
      expect(draft.fields['repeat'], {'every': 'none', 'until': null});
    });
  });

  group('a birthday', () {
    Set<String> whose(String title) => (fresh()..title = title).memberIds;

    test('is all day, every year, and told to the others', () {
      final draft = fresh()..title = 'Zeynep’in doğum günü';
      expect(draft.fields, {
        'title': 'Zeynep’in doğum günü',
        'kind': 'birthday',
        'allDay': true,
        'startsAt': '2026-12-30',
        'endsAt': '2026-12-30',
        'place': null,
        'notes': null,
        'memberIds': ['zeynep'],
        'remindMin': [1440, 0],
        'tellClose': false,
        'repeat': {'every': 'year', 'until': null},
      });
    });

    test('is found in every language, however it is written', () {
      expect(whose("Zeynep'in doğum günü"), {'zeynep'});
      expect(whose('CAN’IN DOĞUM GÜNÜ'), {'can'});
      expect(whose('Ayşenin doğumgünü'), {'ayse'});
      expect(whose('Mehmet’s birthday'), {'mehmet'});
      expect(whose('Birthday: Kemal'), {'kemal'});
      expect(whose('Zeyneps birthday'), {'zeynep'});
      // Canan is somebody else.
      expect(whose('Canan’ın doğum günü'), isEmpty);
      expect(whose('Anneannemin doğum günü'), isEmpty);
    });

    test('is one only as long as the title says so', () {
      final draft = fresh()..title = 'Can’ın doğum günü';
      expect(draft.kind, EventKind.birthday);
      draft.title = 'Can’la dişçi';
      expect(draft.kind, EventKind.appointment);
      expect(draft.isAllDay, isFalse);
      expect(draft.memberIds, {'ayse'});
    });

    test('what the person has said counts more', () {
      final draft = fresh()
        ..title = 'Can’ın doğum günü'
        ..isAllDay = false
        ..memberIds = {'nermin'}
        ..every = Every.none
        ..remindMin = {30};
      expect(draft.fields, containsPair('allDay', false));
      expect(draft.fields, containsPair('memberIds', ['nermin']));
      expect(draft.fields, containsPair('remindMin', [30]));
    });
  });

  group('a change', () {
    final dentist = eventJson(
      'dentist',
      'Diş kontrolü',
      inDays: 7,
      hour: 15,
      minute: 30,
      place: 'Bahariye',
      who: ['can', 'ayse'],
    );

    test('is only what is different', () {
      final draft = of(dentist);
      expect(draft.isTouched, isFalse);
      expect(draft.changes, isEmpty);

      draft.notes = 'Filmleri götür';
      expect(draft.changes, {'notes': 'Filmleri götür'});
      draft.place = ' ';
      expect(draft.changes, {'notes': 'Filmleri götür', 'place': null});
    });

    test('of the time says when it begins, when it ends, and whether it is all '
        'day', () {
      final draft = of(dentist)..time = const TimeOfDay(hour: 17, minute: 0);
      expect(draft.changes, {
        'allDay': false,
        'startsAt': timeToJson(DateTime(2027, 1, 6, 17)),
        'endsAt': timeToJson(DateTime(2027, 1, 6, 18)),
      });
    });

    test('that is taken back is none', () {
      final draft = of(dentist);
      draft
        ..memberIds = {'can'}
        ..memberIds = {'ayse', 'can'}
        ..title = 'Diş'
        ..title = 'Diş kontrolü';
      expect(draft.isTouched, isFalse);
    });

    test('cannot take the title away', () {
      final draft = of(dentist)..title = ' ';
      expect(draft.isTouched, isTrue);
      expect(draft.canBeSaved, isFalse);
    });

    test('of an appointment does not make a birthday of it', () {
      final draft = of(dentist)..title = 'Can’ın doğum günü';
      expect(draft.changes, {'title': 'Can’ın doğum günü'});
    });
  });
}
