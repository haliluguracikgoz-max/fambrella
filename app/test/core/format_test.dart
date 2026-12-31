import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/plain_words.dart' show plain;

void main() {
  setUpAll(FbFormat.prepare);

  test('says for how long the way one says it', () {
    String since(DateTime time, {required DateTime now}) => withClock(
      Clock.fixed(now),
      () => plain(FbFormat(FbLanguage.tr).since(time)),
    );
    final morning = DateTime(2026, 12, 30, 9, 41);
    expect(since(DateTime(2026, 12, 30, 9, 20), now: morning), '21 dakikadır');
    expect(since(DateTime(2026, 12, 30, 1), now: morning), '8 saattir');
    expect(since(DateTime(2026, 12, 29, 18), now: morning), 'dünden beri');
    expect(since(DateTime(2026, 12, 28, 23), now: morning), '2 gündür');
    // Right after midnight the evening is not yet yesterday.
    expect(
      since(DateTime(2026, 12, 29, 22), now: DateTime(2026, 12, 30, 0, 30)),
      '2 saattir',
    );
  });

  test('a day of this week goes by its name', () {
    withClock(Clock.fixed(DateTime(2026, 12, 30, 9, 41)), () {
      List<String> week(FbLanguage language) => [
        for (final day in [30, 29, 28, 24])
          FbFormat(language).weekday(DateTime(2026, 12, day)),
      ];
      expect(week(FbLanguage.tr), ['Bugün', 'Dün', 'Pazartesi', 'Perşembe']);
      expect(week(FbLanguage.es), ['Hoy', 'Ayer', 'Lunes', 'Jueves']);
    });
  });

  test('Arabic has a letter only for a column, elsewhere the whole day', () {
    // Monday to Sunday.
    final days = [for (var i = 28; i < 35; i++) DateTime(2026, 12, i)];
    for (final language in FbLanguage.values) {
      final format = FbFormat(language);
      final (short, column) = (
        days.map(format.shortWeekday).toList(),
        days.map(format.columnWeekday).toList(),
      );
      expect(short.toSet(), hasLength(7), reason: language.code);
      if (language == FbLanguage.ar) {
        expect(short.take(2), ['الاثنين', 'الثلاثاء']);
        expect(column, ['ن', 'ث', 'ر', 'خ', 'ج', 'س', 'ح']);
      } else {
        expect(column, short, reason: language.code);
      }
    }
    expect(FbFormat(FbLanguage.tr).shortWeekday(days.first), 'Pzt');
  });

  test('what somebody typed runs the way its first letter does', () {
    const ltr = TextDirection.ltr;
    const rtl = TextDirection.rtl;
    expect(directionOf('Merhaba', rtl), ltr);
    expect(directionOf('مرحبا Ayşe', ltr), rtl);
    expect(directionOf('5. الطابق', ltr), rtl);
    expect(directionOf('\u{1F600} Ayşe مرحبا', rtl), ltr);
    // No letter at all: like everything around it.
    expect(directionOf('12:30', rtl), rtl);
    expect(directionOf('', ltr), ltr);
  });

  test('a recording is as long as the server says it is', () {
    final format = FbFormat(FbLanguage.tr);
    String long(int ms) => format.recording(Duration(milliseconds: ms));
    // The same numbers as `length` in server/src/modules/chat/phones.ts.
    expect(long(9400), '0:09');
    expect(long(9500), '0:10');
    expect(long(200), '0:01');
    expect(long(59600), '1:00');
    expect(long(120000), '2:00');
    // Only what runs out is rounded up.
    expect(format.countdown(const Duration(milliseconds: 9400)), '0:10');
  });

  test('around New Year nobody says the year of next week', () {
    withClock(Clock.fixed(DateTime(2026, 12, 30, 9, 41)), () {
      final format = FbFormat(FbLanguage.tr);
      String long(int year, int month) =>
          plain(format.longDay(DateTime(year, month, 4)));
      String short(int year) => plain(format.shortDate(DateTime(year, 1, 4)));
      expect(long(2027, 1), '4 Ocak Pazartesi');
      expect(short(2027), '4 Oca');
      expect(long(2026, 1), '4 Ocak Pazar');
      expect(long(2027, 9), '4 Eylül 2027 Cumartesi');
      expect(short(2025), '4 Oca 2025');
    });
  });

  test('the first of a month is written the way each language does', () {
    withClock(Clock.fixed(DateTime(2027, 2, 20)), () {
      List<String> days(FbLanguage language, int month, int day) {
        final format = FbFormat(language);
        final at = DateTime(2027, month, day);
        return [
          format.longDay(at),
          format.shortDate(at),
          format.fullDate(at),
        ].map(plain).toList();
      }

      expect(days(FbLanguage.fr, 3, 1), [
        'lundi 1er mars',
        '1er mars',
        '1er mars 2027',
      ]);
      expect(days(FbLanguage.pt, 3, 1), [
        'segunda-feira, 1º de março',
        '1º de mar.',
        '1º de março de 2027',
      ]);
      expect(days(FbLanguage.tr, 3, 1), [
        '1 Mart Pazartesi',
        '1 Mar',
        '1 Mart 2027',
      ]);
      expect(days(FbLanguage.en, 3, 1), [
        'Monday, March 1',
        'Mar 1',
        'March 1, 2027',
      ]);
      expect(days(FbLanguage.de, 3, 1), [
        'Montag, 1. März',
        '1. März',
        '1. März 2027',
      ]);
      expect(days(FbLanguage.es, 3, 1), [
        'lunes, 1 de marzo',
        '1 mar',
        '1 de marzo de 2027',
      ]);
      expect(days(FbLanguage.ar, 3, 1), [
        'الاثنين، 1 مارس',
        '1 مارس',
        '1 مارس 2027',
      ]);
      // The day stays with its month, whatever stands between them.
      final at = DateTime(2027, 3);
      expect(FbFormat(FbLanguage.fr).date(at), '1er\u00A0mars');
      expect(FbFormat(FbLanguage.pt).date(at), '1º\u00A0de\u00A0março');
      // Only the first: "le onze mars", "onze de março".
      expect(days(FbLanguage.fr, 3, 11).last, '11 mars 2027');
      expect(days(FbLanguage.fr, 3, 21).last, '21 mars 2027');
      expect(days(FbLanguage.pt, 3, 11).last, '11 de março de 2027');
      expect(days(FbLanguage.pt, 3, 2).last, '2 de março de 2027');
    });
  });

  test(
    'Spanish says "e" before a name with the sound i, and "y" before all others',
    () {
      String two(String a, String b) => FbFormat(FbLanguage.es).names([a, b]);
      expect(two('Ana', 'Isabel'), 'Ana e Isabel');
      expect(two('Ana', 'Íñigo'), 'Ana e Íñigo');
      expect(two('Ayşe', 'İrem'), 'Ayşe e İrem');
      expect(two('Ana', 'Hilda'), 'Ana e Hilda');
      expect(two('Agua', 'Hielo'), 'Agua y Hielo');
      expect(two('1 día', '1 hora'), '1 día y 1 hora');
      expect(two('Isabel', 'Ana'), 'Isabel y Ana');
      expect(
        FbFormat(FbLanguage.es).names(['Rey y Reina', 'Ana', 'Inés']),
        'Rey y Reina, Ana e Inés',
      );
    },
  );

  test('Spanish counts to 12 where the phone does', () {
    String at(int hour, {bool use24h = false}) => plain(
      FbFormat(
        FbLanguage.es,
        use24h: use24h,
      ).clock(DateTime(2026, 1, 1, hour, 5)),
    );
    expect(at(0), '12:05 a. m.');
    expect(at(9), '9:05 a. m.');
    expect(at(14), '2:05 p. m.');
    expect(at(14, use24h: true), '14:05');
  });
}
