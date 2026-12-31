import 'package:fambrella/domain/meds/meds.dart';

import '../../support/app.dart';

void main() {
  setUpAll(FbFormat.prepare);

  test('the days of a medicine can be read in every language', () {
    String days(FbLanguage language) {
      final format = FbFormat(language);
      return MedsWords(format.l10n, format).days(const ChosenWeekdays({1, 3}));
    }

    expect(
      {for (final language in FbLanguage.values) language.name: days(language)},
      {
        'tr': 'Pzt ve Çar',
        'en': 'Mon and Wed',
        'de': 'Mo und Mi',
        'es': 'lun y mié',
        'fr': 'lun. et mer.',
        'pt': 'seg. e qua.',
        // Shortened it would be one letter: "ن ور".
        'ar': 'الاثنين والأربعاء',
      },
    );
  });
}
