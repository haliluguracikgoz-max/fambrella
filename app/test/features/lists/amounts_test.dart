import 'package:fambrella/features/lists/data/amounts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  void understands(FbLanguage language, Map<String, (String, String)> lines) {
    for (final MapEntry(key: typed, value: (text, amount)) in lines.entries) {
      test('${language.code}: "$typed"', () {
        final line = splitAmount(typed, language);
        expect((line.text, line.amount), (text, amount));
      });
    }
  }

  void leaves(FbLanguage language, List<String> lines) {
    for (final typed in lines) {
      test('${language.code}: "$typed" stays as it is', () {
        final line = splitAmount(typed, language);
        expect((line.text, line.amount), (typed, null));
      });
    }
  }

  understands(FbLanguage.tr, {
    'Süt x2': ('Süt', '2'),
    'Süt 2x': ('Süt', '2'),
    'Süt×2': ('Süt', '2'),
    '2x süt': ('Süt', '2'),
    '2 kg elma': ('Elma', '2 kg'),
    '2kg elma': ('Elma', '2 kg'),
    'Elma 2kg': ('Elma', '2 kg'),
    'Beyaz peynir 500 g': ('Beyaz peynir', '500 g'),
    'Elma (2 kg)': ('Elma', '2 kg'),
    'elma, 2 kg': ('elma', '2 kg'),
    '1,5 lt kola': ('Kola', '1,5 lt'),
    'Kola 2 x 1 lt': ('Kola', '2 x 1 lt'),
    'Kola 1 lt x2': ('Kola', '1 lt x2'),
    '2-3 kg patates': ('Patates', '2-3 kg'),
    '1 1/2 kg kıyma': ('Kıyma', '1 1/2 kg'),
    '½ kg kaşar': ('Kaşar', '½ kg'),
    'yarım kilo kıyma': ('Kıyma', 'yarım kilo'),
    'bir buçuk kilo ıspanak': ('Ispanak', 'bir buçuk kilo'),
    '2 paket makarna': ('Makarna', '2 paket'),
    '2 paket 500 gr makarna': ('500 gr makarna', '2 paket'),
    '3 diş sarımsak': ('Sarımsak', '3 diş'),
    '1 tüp diş macunu': ('Diş macunu', '1 tüp'),
    '3 nar': ('Nar', '3'),
    '30 yumurta': ('Yumurta', '30'),
    '2 incir': ('İncir', '2'),
    '4 balık': ('Balık', '4'),
    '5 şeftali': ('Şeftali', '5'),
    'Pil 4 adet': ('Pil', '4 adet'),
  });
  leaves(FbLanguage.tr, [
    'Süt',
    '7 Up',
    'Omega 3',
    'Aptamil 2',
    'Bebek bezi 4',
    '1 diş fırçası',
    '2 diş macunu',
    '1 şişe açacağı',
    '1 kutu oyunu',
    '1 çift kişilik nevresim',
    '6 maden suyu',
    '2 kişilik',
    '38 beden',
    '6’lı yumurta',
    '2XL tişört',
    '4x4 lastik',
    'Matrix2',
    '2 paket',
    '2 kg',
    '3',
    'x2',
    '1000 parça yapboz',
    'yarım ekmek',
    'Kapı kolu 2,5',
  ]);

  understands(FbLanguage.en, {
    'milk x2': ('milk', '2'),
    '2 lbs of apples': ('Apples', '2 lbs'),
    '2 cans tuna': ('Tuna', '2 cans'),
    'a can of tuna': ('Tuna', 'a can'),
    'half a dozen eggs': ('Eggs', 'half a dozen'),
    'a dozen eggs': ('Eggs', 'a dozen'),
    'Milk 1 gallon': ('Milk', '1 gallon'),
    'a pound and a half of butter': ('Butter', 'a pound and a half'),
    '3 lemons': ('Lemons', '3'),
  });
  leaves(FbLanguage.en, [
    '1 can opener',
    '2 bags for life',
    '3 in 1 coffee',
    '3 Musketeers',
    '2 percent milk',
  ]);

  understands(FbLanguage.de, {
    '2 Flaschen Wasser': ('Wasser', '2 Flaschen'),
    'ein halbes Kilo Hack': ('Hack', 'ein halbes Kilo'),
    '3 Äpfel': ('Äpfel', '3'),
  });
  leaves(FbLanguage.de, ['1 Dosenöffner fürs Boot', '1 Beutel für Staub']);

  understands(FbLanguage.es, {
    '2 kilos de tomates': ('Tomates', '2 kilos'),
    'un kilo y medio de carne': ('Carne', 'un kilo y medio'),
    'media docena de huevos': ('Huevos', 'media docena'),
    '2 botellas de agua': ('Agua', '2 botellas'),
  });
  understands(FbLanguage.fr, {
    "1 kg d'oranges": ('Oranges', '1 kg'),
    'une demi-douzaine d’œufs': ('Œufs', 'une demi-douzaine'),
    '2 paquets de pâtes': ('Pâtes', '2 paquets'),
  });
  leaves(FbLanguage.fr, ['1 sac à dos', '1 livre pour Zoé']);
  understands(FbLanguage.pt, {
    'meia dúzia de ovos': ('Ovos', 'meia dúzia'),
    '2 garrafas de água': ('Água', '2 garrafas'),
  });
  understands(FbLanguage.ar, {
    '٢ كيلو تفاح': ('تفاح', '2 كيلو'),
    'نصف كيلو لحم': ('لحم', 'نصف كيلو'),
    'حليب x٢': ('حليب', '2'),
  });

  test('a number belongs to what the family has written before', () {
    const known = ['Maden suyu', 'Yumurta'];
    ListLine read(String typed) =>
        splitAmount(typed, FbLanguage.tr, known: known);
    expect(read('6 maden suyu'), (text: 'Maden suyu', amount: '6'));
    expect(read('YUMURTA 30'), (text: 'Yumurta', amount: '30'));
    expect(read('Omega 3'), (text: 'Omega 3', amount: null));
  });

  test('spaces are tidied, long amounts stay in the text', () {
    expect(splitAmount('  Beyaz   peynir ', FbLanguage.tr), (
      text: 'Beyaz peynir',
      amount: null,
    ));
  });

  test('capitals make no difference, also with the two Turkish letters i', () {
    expect(isSameText('İNCİR', 'incir', FbLanguage.tr), isTrue);
    expect(isSameText('ISPANAK', 'ıspanak', FbLanguage.tr), isTrue);
    expect(isSameText('Ispanak', 'ispanak', FbLanguage.tr), isFalse);
    expect(isSameText('Milk', 'MILK', FbLanguage.en), isTrue);
  });
}
