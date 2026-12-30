import 'package:characters/characters.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';

/// What somebody typed, taken apart: "2 kg elma" is "Elma" and "2 kg".
typedef ListLine = ({String text, String? amount});

/// Finds the amount in a line of a shopping list.
///
/// It takes only what is certainly one: a number with a unit, "x2", or a number with
/// one plain word or with something the family has written before ([known]). All the
/// rest stays in the text as it was typed, so a line that is not understood has lost
/// nothing.
ListLine splitAmount(
  String typed,
  FbLanguage language, {
  Iterable<String> known = const [],
}) {
  final line = typed.trim().replaceAll(RegExp(r'\s+'), ' ');
  final found = _Grammar.of(language).read(westernDigits(line), known);
  // As much as the server takes.
  if (found == null || found.amount!.length > 40) {
    return (text: line, amount: null);
  }
  return found;
}

/// The same words, whatever their capitals. The server compares them like this too.
bool isSameText(String a, String b, FbLanguage language) =>
    _small(a, language) == _small(b, language);

/// Whether one of the words begins with what somebody has typed so far.
bool hasWordLike(String text, String typed, FbLanguage language) {
  final small = _small(text, language);
  final begin = _small(typed, language);
  return small.startsWith(begin) || small.contains(' $begin');
}

String _small(String text, FbLanguage language) => language == FbLanguage.tr
    ? text.replaceAll('İ', 'i').replaceAll('I', 'ı').toLowerCase()
    : text.toLowerCase();

/// How a language speaks about amounts, as parts of regular expressions.
class _Words {
  const _Words({
    required this.units,
    required this.counts,
    this.unitsOf,
    this.of = '',
    this.half = '',
    required this.notAfterUnit,
    required this.notAlone,
  });

  /// "2 paket makarna"
  final String units;

  /// Units that need [of] in front of the thing: "a can of tuna", because there is
  /// also the "can opener".
  final String? unitsOf;

  /// Numbers as words. They count only with a unit.
  final String counts;
  final String of;

  /// "un kilo y medio"
  final String half;

  /// What begins like this makes the unit a part of the thing: "1 diş fırçası".
  final String notAfterUnit;

  /// "38 beden" is not a number of things.
  final String notAlone;
}

const _metric = 'kg|g|gr|mg|l|lt|ltr|ml|cl|dl|m|cm|mm|kilo';

const _words = {
  FbLanguage.tr: _Words(
    units:
        'kilogram|gram|litre|metre|adet|tane|paket|pk|kutu|şişe|kavanoz|poşet|'
        'demet|bağ|dilim|baş|diş|düzine|koli|kasa|kova|torba|çuval|tüp|rulo|teneke|'
        'bidon|tepsi|file|salkım|top|çift|deste|somun|kalıp|kiloluk|litrelik|gramlık',
    counts:
        '(?:bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)(?: buçuk)?|yarım|çeyrek',
    notAfterUnit:
        'fırça|macun|ipi|ağrı|örtü|kapağ|açacağ|oyun|altlığ|askı|taraflı|kişilik',
    notAlone:
        r'numara|beden|yaş|boy|gün|saat|ay|sezon|(?!şeftali)\S{4,}l[ıiuü]k?',
  ),
  FbLanguage.en: _Words(
    units:
        'kilos|kilograms?|grams?|lit(?:re|er)s?|met(?:re|er)s?|lbs?|pounds?|oz|'
        'ounces?|pints?|gallons?|quarts?|dozen|packs|packets|packages|boxes|bottles|'
        'jars|cans|tins|bags|bunches|loaves|slices|rolls|cartons|tubs|tubes|pieces|'
        'pcs|heads|cloves|cases|crates|cups|pairs|sticks|bars|sacks',
    unitsOf:
        'pack|packet|package|box|bottle|jar|can|tin|bag|bunch|loaf|slice|roll|carton|'
        'tub|tube|piece|head|clove|case|crate|cup|pair|stick|bar|sack',
    counts:
        'half an?|half|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve',
    of: 'of ',
    half: ' and a half',
    notAfterUnit: 'for |with |from ',
    notAlone: 'size|days?|years?|inch|percent',
  ),
  FbLanguage.de: _Words(
    units:
        'kilogramm|gramm|liter|meter|pfund|stück|stk|packung|packungen|pck|pkg|'
        'päckchen|pakete?|flaschen?|dosen?|glas|gläser|beutel|tüten?|bund|kisten?|'
        'kasten|kästen|becher|tafeln?|rollen?|scheiben?|netze?|kopf|köpfe|zehen?|'
        'schachteln?|kartons?|tuben?|dutzend|laibe?|sack|säcke|paar|riegel|stangen?',
    counts:
        'eine? halbe[ns]?|eine?|einen|zwei|drei|vier|fünf|sechs|sieben|acht|neun|'
        'zehn|halbe[ns]?|anderthalb|eineinhalb',
    notAfterUnit: 'für |mit |ohne |zum |zur |aus ',
    notAlone: 'uhr|tage?|jahre?|prozent',
  ),
  FbLanguage.es: _Words(
    units: 'kilos|kilogramos?|gramos?|litros?|metros?|docenas?|unidad|unidades',
    unitsOf:
        'libras?|paquetes?|botellas?|latas?|cajas?|bolsas?|botes?|tarros?|frascos?|'
        'manojos?|barras?|trozos?|piezas?|rollos?|cartón|cartones|briks?|garrafas?|'
        'cabezas?|dientes?|rebanadas?|lonchas?|tabletas?|sacos?|par|pares|mallas?',
    counts:
        'una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|medi[oa]|un cuarto',
    of: 'de ',
    half: ' y (?:medi[oa]|cuarto)',
    notAfterUnit: 'para |con |y ',
    notAlone: 'días?|años?',
  ),
  FbLanguage.fr: _Words(
    units: 'kilos|kilogrammes?|grammes?|litres?|mètres?|douzaines?',
    unitsOf:
        'livres?|demi-(?:kilo|livre|litre|douzaine)|pièces?|paquets?|bouteilles?|'
        'bo[iî]tes?|sachets?|sacs?|pots?|bottes?|tranches?|rouleaux?|barquettes?|'
        'briques?|tubes?|têtes?|gousses?|cartons?|plaquettes?|tablettes?|bocal|'
        'bocaux|filets?|cageots?|packs?|canettes?|paires?',
    counts: 'une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|demi',
    of: "(?:de |d['’])",
    half: ' et demie?',
    notAfterUnit: 'pour |avec |à |et ',
    notAlone: 'jours?|ans?',
  ),
  FbLanguage.pt: _Words(
    units:
        'kilos|quilos?|quilogramas?|gramas?|litros?|metros?|dúzias?|unidades?',
    unitsOf:
        'pacotes?|garrafas?|latas?|caixas?|sacos?|potes?|frascos?|maços?|fatias?|'
        'peças?|rolos?|barras?|bandejas?|cabeças?|dentes?|cartelas?|par|pares|tubos?|'
        'pés?',
    counts: 'uma?|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|mei[oa]',
    of: 'de ',
    half: ' e mei[oa]',
    notAfterUnit: 'para |com |e ',
    notAlone: 'dias?|anos?',
  ),
  FbLanguage.ar: _Words(
    units:
        'كيلو|كيلوغرام|كيلوجرام|كجم|كغ|كغم|غرام|جرام|جم|غ|لتر|ليتر|مل|متر|علبة|علب|'
        'كيس|أكياس|زجاجة|زجاجات|قنينة|عبوة|عبوات|رزمة|ربطة|حبة|حبات|دزينة|كرتونة|'
        'قطعة|قطع|صندوق|رغيف|أرغفة',
    counts: 'نصف|ربع',
    of: 'من ',
    notAfterUnit: 'مع |بدون ',
    notAlone: 'أيام|يوم|سنوات|سنة',
  ),
};

class _Grammar {
  _Grammar._(this._language, _Words w)
    : _front = [
        _line('^(?<amount>${_measure(w, w.units)}) (?:${w.of})?(?<text>.+)\$'),
        if (w.unitsOf case final units?)
          _line('^(?<amount>${_measure(w, units)}) ${w.of}(?<text>.+)\$'),
      ],
      _behind = _line(
        '^(?<text>.+?),? \\(?'
        '(?<amount>${_measure(w, _allOf(w))}(?: ?[x×] ?\\d{1,3})?)\\)?\$',
      ),
      _notAfterUnit = _line('^(?:${w.notAfterUnit})'),
      _notAlone = _line('^(?:${w.notAlone}|$_metric|${_allOf(w)})\$');

  static final _all = <FbLanguage, _Grammar>{};

  static _Grammar of(FbLanguage language) =>
      _all[language] ??= _Grammar._(language, _words[language]!);

  static String _allOf(_Words w) => [w.units, ?w.unitsOf].join('|');

  static const _decimal = r'\d{1,4}(?:[.,]\d{1,3})?';
  static const _number =
      r'(?:(?:\d{1,3} )?\d{1,2}/\d{1,2}|\d{0,3} ?[¼½¾⅓⅔]|'
      '$_decimal(?: ?[-–] ?$_decimal)?)(?: buçuk)?';

  /// "2 kg", "2kg", "1,5 lt", "½ kilo", "yarım kilo", "2 x 1 lt"
  static String _measure(_Words w, String units) =>
      '(?:\\d{1,3} ?[x×] ?)?(?:$_number ?|(?:${w.counts}) )'
      '(?:$_metric|$units)\\.?(?:${w.half})?';

  static RegExp _line(String source) =>
      RegExp(source, caseSensitive: false, unicode: true);

  /// "Süt x2", "Süt 2x", "2x süt"
  static final _times = [
    _line(r'^(?<text>.+?)(?: x| ?[×*]) ?(?<amount>\d{1,3})$'),
    _line(r'^(?<text>.+) (?<amount>\d{1,3}) ?[x×]$'),
  ];
  static final _timesFront = _line(r'^(?<amount>\d{1,3}) ?[x×*] (?<text>.+)$');

  static final _numberFront = _line(r'^(?<amount>\d{1,3}) (?<text>.+)$');
  static final _numberBehind = _line(r'^(?<text>.+) (?<amount>\d{1,3})$');
  static final _word = _line(r'^\p{L}{3,}$');
  static final _digitThenUnit = _line(r'(?<=\d)(?=(?!x)\p{L})');

  final FbLanguage _language;
  final List<RegExp> _front;
  final RegExp _behind;
  final RegExp _notAfterUnit;
  final RegExp _notAlone;

  ListLine? read(String line, Iterable<String> known) {
    for (final pattern in _front) {
      final found = _match(pattern, line, isFront: true);
      if (found != null && !_notAfterUnit.hasMatch(found.text)) return found;
    }
    for (final pattern in [_behind, ..._times]) {
      final found = _match(pattern, line);
      if (found != null) return found;
    }
    return _match(_timesFront, line, isFront: true) ??
        _numberAlone(_numberFront, line, known, isFront: true) ??
        _numberAlone(_numberBehind, line, known);
  }

  ListLine? _match(RegExp pattern, String line, {bool isFront = false}) {
    final match = pattern.firstMatch(line);
    if (match == null) return null;
    final text = match.namedGroup('text')!;
    return (
      // The keyboard gave the capital letter to the number.
      text: isFront ? _language.sentence(text) : text,
      amount: match.namedGroup('amount')!.replaceAll(_digitThenUnit, ' '),
    );
  }

  /// Without a unit a number may belong to the name: "7 Up", "Omega 3".
  ListLine? _numberAlone(
    RegExp pattern,
    String line,
    Iterable<String> known, {
    bool isFront = false,
  }) {
    final match = pattern.firstMatch(line);
    if (match == null) return null;
    final text = match.namedGroup('text')!;
    final amount = match.namedGroup('amount')!;
    final before = known.firstWhereOrNull(
      (one) => isSameText(one, text, _language),
    );
    if (before != null) return (text: before, amount: amount);

    final first = text.characters.first;
    final isName = _language != FbLanguage.de && first != first.toLowerCase();
    if (!isFront || isName || !_word.hasMatch(text)) return null;
    if (_notAlone.hasMatch(text)) return null;
    return (text: _language.sentence(text), amount: amount);
  }
}
