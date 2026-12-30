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
}
