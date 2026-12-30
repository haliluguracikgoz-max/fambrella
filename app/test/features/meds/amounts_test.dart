import 'package:fambrella/features/meds/ui/amounts.dart';

import '../../support/app.dart';

void main() {
  setUpAll(FbFormat.prepare);
  final turkish = FbFormat(FbLanguage.tr);

  group('an amount', () {
    test('is written the way people say it', () {
      String write(double n, AmountKind kind) => Amount(n, kind).text(turkish);
      expect(write(1, AmountKind.tablet), '1 tablet');
      expect(write(0.5, AmountKind.tablet), '½ tablet');
      expect(write(1.5, AmountKind.tablet), '1½ tablet');
      expect(write(2.5, AmountKind.millilitre), '2,5 ml');
      expect(const Amount.other(2, 'poşet').text(turkish), '2 poşet');
    });

    test('has the right number in English', () {
      final english = FbFormat(FbLanguage.en);
      String write(double n) => Amount(n, AmountKind.tablet).text(english);
      expect(write(0.5), '½ tablet');
      expect(write(1), '1 tablet');
      expect(write(1.5), '1½ tablets');
      expect(write(2), '2 tablets');
      expect(AmountKind.tablet.word(english, 1), 'tablet');
      expect(AmountKind.tablet.word(english, 3), 'tablets');
    });

    test(
      'is understood again, whoever has written it in whichever language',
      () {
        for (final language in FbLanguage.values) {
          final format = FbFormat(language);
          for (final kind in AmountKind.values) {
            for (final n in [1.0, 2.0, 5.0, if (kind.hasHalves) 0.5, 2.5]) {
              final text = Amount(n, kind).text(format);
              expect(Amount.parse(text), Amount(n, kind), reason: text);
            }
          }
        }
      },
    );

    test('of something we have no word for stays as it was written', () {
      expect(Amount.parse('2 poşet'), const Amount.other(2, 'poşet'));
      expect(Amount.parse('0,5 bant'), const Amount.other(0.5, 'bant'));
      expect(Amount.parse('biraz krem'), const Amount.other(1, 'biraz krem'));
      expect(Amount.parse('3'), const Amount.other(3, ''));
    });
  });
}
