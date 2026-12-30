import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/l10n.dart';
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

  test('French counts the first of a month', () {
    withClock(Clock.fixed(DateTime(2026, 12, 30, 9, 41)), () {
      final format = FbFormat(FbLanguage.fr);
      List<String> of(DateTime day) => [
        plain(format.longDay(day)),
        plain(format.date(day)),
        plain(format.shortDate(day)),
        plain(format.fullDate(day)),
      ];
      expect(of(DateTime(2027, 5)), [
        'samedi 1er mai',
        '1er mai',
        '1er mai',
        '1er mai 2027',
      ]);
      // Neither another day nor the month takes the ending.
      expect(of(DateTime(2027, 1, 11)).first, 'lundi 11 janvier');
      expect(
        plain(format.fullDate(DateTime(2027, 11, 21))),
        '21 novembre 2027',
      );
      expect(
        plain(FbFormat(FbLanguage.es).fullDate(DateTime(2027, 5))),
        '1 de mayo de 2027',
      );
    });
  });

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
