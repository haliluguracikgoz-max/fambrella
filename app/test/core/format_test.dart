import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUpAll(FbFormat.prepare);

  test('around New Year nobody says the year of next week', () {
    withClock(Clock.fixed(DateTime(2026, 12, 30, 9, 41)), () {
      final format = FbFormat(FbLanguage.tr);
      expect(format.longDay(DateTime(2027, 1, 4)), '4 Ocak Pazartesi');
      expect(format.shortDate(DateTime(2027, 1, 4)), '4 Oca');
      expect(format.longDay(DateTime(2026, 1, 4)), '4 Ocak Pazar');
      expect(format.longDay(DateTime(2027, 9, 4)), '4 Eylül 2027 Cumartesi');
      expect(format.shortDate(DateTime(2025, 1, 4)), '4 Oca 2025');
    });
  });
}
