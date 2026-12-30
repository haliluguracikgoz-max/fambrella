import 'package:fambrella/core/l10n/digits.dart';
import 'package:flutter/foundation.dart';

/// A telephone number in the one form that can be dialled from everywhere, `+905550000001`.
///
/// ```dart
/// final phone = PhoneNumber.read('0555 000 00 01', countryCode: '90');
/// phone!.dialled; // +905550000001, what the server keeps and an SMS is sent to
/// '$phone';       // +90 555 000 00 01, for the eye
/// ```
///
/// Nothing here refuses a number because it looks odd: a wrong refusal in front of an
/// emergency contact is worse than an odd number. What can be said for certain is said
/// ([seemsWrong], [getsNoSms]), the decision stays with the person.
@immutable
class PhoneNumber {
  const PhoneNumber._(this.countryCode, this._rest);

  /// A number as it is kept.
  factory PhoneNumber.parse(String dialled) =>
      PhoneNumber._from(dialled.replaceAll(_notDigit, ''));

  factory PhoneNumber._from(String digits) {
    final length = switch (digits) {
      _ when digits.startsWith(RegExp('[17]')) => 1,
      _ when digits.startsWith(_twoDigits) => 2,
      _ => 3,
    };
    final end = length.clamp(0, digits.length);
    return PhoneNumber._(digits.substring(0, end), digits.substring(end));
  }

  /// `90` for Türkiye, always the shortest that fits: no code begins like another one.
  final String countryCode;
  final String _rest;

  /// What people type, with spaces, brackets or the digits of an Arabic keyboard.
  /// Without a "+" it belongs to the country of [countryCode].
  ///
  /// Null when nothing can be dialled from everywhere, see [PhoneProblem].
  static PhoneNumber? read(String typed, {String? countryCode}) =>
      _read(typed, countryCode).$1;

  /// Why [read] gives no number.
  static PhoneProblem? problemOf(String typed, {String? countryCode}) =>
      _read(typed, countryCode).$2;

  static (PhoneNumber?, PhoneProblem?) _read(String typed, String? own) {
    final text = westernDigits(typed);
    var digits = text.replaceAll(_notDigit, '');
    if (digits.isEmpty) return (null, PhoneProblem.empty);
    var isWhole = text.contains(_plus);
    if (!isWhole) {
      if (digits.length <= 4) return (null, PhoneProblem.short);
      final out = own == '1' ? '011' : '00';
      if (digits.startsWith(out)) {
        digits = digits.substring(out.length);
        isWhole = true;
      } else if (own == null) {
        return (null, PhoneProblem.noCountry);
      } else {
        // "90 555 000 00 01": the plus was forgotten.
        final (_, length) = _plans[own] ?? _usual;
        isWhole =
            length != null &&
            digits.length == own.length + length &&
            digits.startsWith(own);
      }
    }
    final number = isWhole
        ? PhoneNumber._from(digits)
        : PhoneNumber._(own!, digits);
    final clean = PhoneNumber._(
      number.countryCode,
      _withoutPrefix(number.countryCode, number._rest),
    );
    // The server keeps 7 to 15 digits, and none begins with a zero.
    final count = clean.countryCode.length + clean._rest.length;
    return switch (count) {
      _ when clean.countryCode.startsWith('0') => (
        null,
        PhoneProblem.noCountry,
      ),
      < 7 => (null, PhoneProblem.tooFew),
      > 15 => (null, PhoneProblem.tooMany),
      _ => (clean, null),
    };
  }

  /// "0555" at home is "555" behind the code, also for whoever types "+90 0555".
  static String _withoutPrefix(String code, String rest) {
    final (prefix, length) = _plans[code] ?? _usual;
    if (prefix.isEmpty || !rest.startsWith(prefix)) return rest;
    // An "8" or a "1" in front belongs to the number unless there is one digit too many.
    final isSure = prefix.startsWith('0') || rest.length > length!;
    return isSure ? rest.substring(prefix.length) : rest;
  }

  String get dialled => '+$countryCode$_rest';

  /// The number of digits is not the one of this country. Only where all numbers have
  /// the same length.
  bool get seemsWrong => switch (_plans[countryCode]) {
    (_, final int length) => _rest.length != length,
    _ => false,
  };

  /// It is certainly no mobile phone. False where the number does not tell.
  bool get getsNoSms => switch (_mobile[countryCode]) {
    final starts? => !seemsWrong && !starts.any(_rest.startsWith),
    null => false,
  };

  /// "+90 555 000 00 01"
  @override
  String toString() {
    final groups = <String>[];
    var left = _rest;
    final inPairs = _rest.length == 10 && _pairsAtTheEnd.contains(countryCode);
    while (left.length > 4 || (inPairs && left.length > 2)) {
      final length = inPairs && left.length <= 4 ? 2 : 3;
      groups.add(left.substring(0, length));
      left = left.substring(length);
    }
    return ['+$countryCode', ...groups, if (left.isNotEmpty) left].join(' ');
  }

  @override
  bool operator ==(Object other) =>
      other is PhoneNumber && other.dialled == dialled;

  @override
  int get hashCode => dialled.hashCode;

  static final _notDigit = RegExp('[^0-9]');

  /// In front of the first digit, also behind a word: "Tel: +90 …".
  static final _plus = RegExp(r'^[^0-9]*[+\uff0b]');

  /// The codes with two digits. "1" and "7" stand alone, all others have three.
  static final _twoDigits = RegExp(
    '2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]',
  );

  /// What stands in front at home, and how many digits come after it if that never
  /// changes. Everywhere else it is a zero.
  static const _usual = ('0', null as int?);
  static const _plans = <String, (String, int?)>{
    '1': ('1', 10),
    '7': ('8', 10),
    '33': ('0', 9),
    '34': ('', 9),
    '36': ('06', null),
    '48': ('', 9),
    '90': ('0', 10),
    '370': ('8', 8),
    '375': ('80', 9),
    '993': ('8', 8),
    // Here the zero is a part of the number.
    '39': ('', null),
    '225': ('', null),
    '229': ('', null),
    '242': ('', null),
    '378': ('', null),
  };

  /// How mobile numbers begin, where the plan of the country says it for certain.
  static const _mobile = {
    '20': ['1'],
    '31': ['6'],
    '32': ['4'],
    '33': ['6', '7'],
    '34': ['6', '7'],
    '39': ['3'],
    '41': ['7'],
    '43': ['6'],
    '44': ['7'],
    '49': ['15', '16', '17'],
    '90': ['5'],
    '966': ['5'],
    '971': ['5'],
  };

  static const _pairsAtTheEnd = {'7', '90'};
}

/// Why something typed is not a number that can be dialled from everywhere.
enum PhoneProblem {
  empty,

  /// 112, 155, 911: a service, not a person.
  short,

  /// The country is not known, and there is no "+".
  noCountry,
  tooFew,
  tooMany,
}

/// The code in front of the numbers of a [region] such as `TR`, or null.
String? countryCodeOf(String? region) => _codes[region?.toUpperCase()];

/// The region of a phone by the ITU's list of codes, 30 December 2026.
final Map<String, String> _codes = {
  for (final MapEntry(key: code, value: regions) in const {
    '1':
        'US CA AG AI AS BB BM BS DM DO GD GU JM KN KY LC MP MS PR SX TC TT VC VG VI',
    '7': 'RU KZ',
    '20': 'EG',
    '27': 'ZA',
    '30': 'GR',
    '31': 'NL',
    '32': 'BE',
    '33': 'FR',
    '34': 'ES',
    '36': 'HU',
    '39': 'IT VA',
    '40': 'RO',
    '41': 'CH',
    '43': 'AT',
    '44': 'GB GG IM JE',
    '45': 'DK',
    '46': 'SE',
    '47': 'NO SJ',
    '48': 'PL',
    '49': 'DE',
    '51': 'PE',
    '52': 'MX',
    '53': 'CU',
    '54': 'AR',
    '55': 'BR',
    '56': 'CL',
    '57': 'CO',
    '58': 'VE',
    '60': 'MY',
    '61': 'AU CC CX',
    '62': 'ID',
    '63': 'PH',
    '64': 'NZ',
    '65': 'SG',
    '66': 'TH',
    '81': 'JP',
    '82': 'KR',
    '84': 'VN',
    '86': 'CN',
    '90': 'TR',
    '91': 'IN',
    '92': 'PK',
    '93': 'AF',
    '94': 'LK',
    '95': 'MM',
    '98': 'IR',
    '211': 'SS',
    '212': 'MA EH',
    '213': 'DZ',
    '216': 'TN',
    '218': 'LY',
    '220': 'GM',
    '221': 'SN',
    '222': 'MR',
    '223': 'ML',
    '224': 'GN',
    '225': 'CI',
    '226': 'BF',
    '227': 'NE',
    '228': 'TG',
    '229': 'BJ',
    '230': 'MU',
    '231': 'LR',
    '232': 'SL',
    '233': 'GH',
    '234': 'NG',
    '235': 'TD',
    '236': 'CF',
    '237': 'CM',
    '238': 'CV',
    '239': 'ST',
    '240': 'GQ',
    '241': 'GA',
    '242': 'CG',
    '243': 'CD',
    '244': 'AO',
    '245': 'GW',
    '246': 'IO',
    '248': 'SC',
    '249': 'SD',
    '250': 'RW',
    '251': 'ET',
    '252': 'SO',
    '253': 'DJ',
    '254': 'KE',
    '255': 'TZ',
    '256': 'UG',
    '257': 'BI',
    '258': 'MZ',
    '260': 'ZM',
    '261': 'MG',
    '262': 'RE YT',
    '263': 'ZW',
    '264': 'NA',
    '265': 'MW',
    '266': 'LS',
    '267': 'BW',
    '268': 'SZ',
    '269': 'KM',
    '290': 'SH',
    '291': 'ER',
    '297': 'AW',
    '298': 'FO',
    '299': 'GL',
    '350': 'GI',
    '351': 'PT',
    '352': 'LU',
    '353': 'IE',
    '354': 'IS',
    '355': 'AL',
    '356': 'MT',
    '357': 'CY',
    '358': 'FI AX',
    '359': 'BG',
    '370': 'LT',
    '371': 'LV',
    '372': 'EE',
    '373': 'MD',
    '374': 'AM',
    '375': 'BY',
    '376': 'AD',
    '377': 'MC',
    '378': 'SM',
    '380': 'UA',
    '381': 'RS',
    '382': 'ME',
    '383': 'XK',
    '385': 'HR',
    '386': 'SI',
    '387': 'BA',
    '389': 'MK',
    '420': 'CZ',
    '421': 'SK',
    '423': 'LI',
    '500': 'FK',
    '501': 'BZ',
    '502': 'GT',
    '503': 'SV',
    '504': 'HN',
    '505': 'NI',
    '506': 'CR',
    '507': 'PA',
    '508': 'PM',
    '509': 'HT',
    '590': 'GP BL MF',
    '591': 'BO',
    '592': 'GY',
    '593': 'EC',
    '594': 'GF',
    '595': 'PY',
    '596': 'MQ',
    '597': 'SR',
    '598': 'UY',
    '599': 'CW BQ',
    '670': 'TL',
    '672': 'NF',
    '673': 'BN',
    '674': 'NR',
    '675': 'PG',
    '676': 'TO',
    '677': 'SB',
    '678': 'VU',
    '679': 'FJ',
    '680': 'PW',
    '681': 'WF',
    '682': 'CK',
    '683': 'NU',
    '685': 'WS',
    '686': 'KI',
    '687': 'NC',
    '688': 'TV',
    '689': 'PF',
    '690': 'TK',
    '691': 'FM',
    '692': 'MH',
    '850': 'KP',
    '852': 'HK',
    '853': 'MO',
    '855': 'KH',
    '856': 'LA',
    '880': 'BD',
    '886': 'TW',
    '960': 'MV',
    '961': 'LB',
    '962': 'JO',
    '963': 'SY',
    '964': 'IQ',
    '965': 'KW',
    '966': 'SA',
    '967': 'YE',
    '968': 'OM',
    '970': 'PS',
    '971': 'AE',
    '972': 'IL',
    '973': 'BH',
    '974': 'QA',
    '975': 'BT',
    '976': 'MN',
    '977': 'NP',
    '992': 'TJ',
    '993': 'TM',
    '994': 'AZ',
    '995': 'GE',
    '996': 'KG',
    '998': 'UZ',
  }.entries)
    for (final region in regions.split(' ')) region: code,
};
