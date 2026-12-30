import 'dart:math' as math;

final _address = RegExp(r'^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[a-zA-Z]{2,}$');

/// Whether [text] can be an e-mail address at all. Only catches what is certainly
/// incomplete, the server has the last word.
bool isAddress(String text) =>
    _address.hasMatch(text.trim()) && !text.contains('..');

/// The address that was probably meant: `ayse@gmial.com` gives `ayse@gmail.com`. Null
/// when nothing looks wrong. It is offered, never put in by itself.
String? betterAddress(String text) {
  // Lower case would turn this letter into a right one without a word.
  final typed = text.trim().replaceAll('İ', 'ı').toLowerCase();
  final at = typed.lastIndexOf('@');
  if (at < 1 || at == typed.length - 1) return null;
  final better =
      '${_plain(typed.substring(0, at))}@'
      '${_betterDomain(_plain(typed.substring(at + 1)))}';
  return better == typed || !isAddress(better) ? null : better;
}

/// Without what a phone keyboard slips in: the Turkish ı, accents, a comma for the dot,
/// spaces and doubled dots. No provider hands out addresses with them.
String _plain(String part) => part
    .replaceAllMapped(_letters, (m) => _plainLetters[m[0]]!)
    .replaceAll(RegExp(r'\s+'), '')
    .replaceAll(RegExp('[,.]+'), '.')
    .replaceAll(RegExp(r'^\.|\.$'), '');

const _plainLetters = {
  'ı': 'i', 'i\u0307': 'i', 'ş': 's', 'ğ': 'g', 'ü': 'u', 'ö': 'o', 'ç': 'c', //
  'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ã': 'a', 'é': 'e', 'è': 'e',
  'ê': 'e', 'ë': 'e', 'í': 'i', 'î': 'i', 'ï': 'i', 'ó': 'o', 'ô': 'o',
  'õ': 'o', 'ú': 'u', 'û': 'u', 'ù': 'u', 'ñ': 'n',
};
final _letters = RegExp(_plainLetters.keys.join('|'));

/// Where a typo is nearly always one of these. In the order of how many people use them.
const _common = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'yahoo.com',
  'googlemail.com',
  'protonmail.com',
  'yandex.com',
  'mynet.com',
  'outlook.com.tr',
  'yahoo.com.tr',
  'yandex.com.tr',
  't-online.de',
  'hotmail.de',
  'outlook.de',
  'freenet.de',
  'hotmail.fr',
  'outlook.fr',
  'wanadoo.fr',
  'laposte.net',
  'orange.fr',
  'yahoo.fr',
  'hotmail.es',
  'outlook.es',
  'yahoo.es',
  'yahoo.com.br',
  'outlook.com.br',
  'terra.com.br',
  'uol.com.br',
  'bol.com.br',
];

/// Right as they are, although they look like a typo of another one.
const _right = {
  'mail.com', 'email.com', 'ymail.com', 'rocketmail.com', 'live.com', //
  'live.de', 'live.fr', 'live.com.tr', 'msn.com', 'me.com', 'mac.com',
  'aol.com', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'gmx.com', 'gmx.fr',
  'web.de', 'yahoo.de', 'yahoo.it', 'yahoo.ca', 'yahoo.in', 'yahoo.co.uk',
  'hotmail.it', 'hotmail.be', 'hotmail.ch', 'hotmail.nl', 'hotmail.co.uk',
  'hotmail.com.tr', 'hotmail.com.br', 'outlook.it', 'outlook.be',
  'outlook.at', 'outlook.pt', 'outlook.sa', 'yandex.ru', 'yandex.com.br',
  'free.fr', 'sfr.fr', 'proton.me', 'pm.me',
};

/// Endings that do not exist, next to the one that was meant.
final _brokenCom = RegExp(
  r'\.(con|cmo|ocm|vom|xom|comm|coom|cim|cpm|clm|ckm|comn|copm|c0m|coml)$',
);

/// These have no address in any country, only the one with `.com`.
final _onlyCom = RegExp(r'^(gmail|icloud|googlemail|protonmail)(\..*)?$');

String _betterDomain(String domain) {
  if (_common.contains(domain) || _right.contains(domain)) return domain;
  final only = _onlyCom.firstMatch(domain);
  if (only != null) return '${only[1]}.com';
  if (!domain.contains('.')) {
    final whole = '$domain.com';
    if (_common.contains(whole)) return whole;
  }
  String? best;
  var least = 3;
  for (final known in _common) {
    final typos = _typos(domain, known);
    // Two typos only where the name is long enough to be sure.
    final allowed = known.length > 9 || known == _common.first ? 2 : 1;
    final sameStart = domain[0] == known[0];
    if (typos < least && (typos == 1 || typos <= allowed && sameStart)) {
      best = known;
      least = typos;
    }
  }
  return best ?? domain.replaceFirst(_brokenCom, '.com');
}

/// How many letters were left out, added, changed or swapped with their neighbour.
int _typos(String a, String b) {
  if ((a.length - b.length).abs() > 2) return 3;
  final rows = [
    for (var i = 0; i <= a.length; i++) List.filled(b.length + 1, 0),
  ];
  for (var i = 0; i <= a.length; i++) {
    for (var j = 0; j <= b.length; j++) {
      if (i == 0 || j == 0) {
        rows[i][j] = i + j;
        continue;
      }
      final same = a[i - 1] == b[j - 1];
      var least = math.min(
        math.min(rows[i - 1][j], rows[i][j - 1]) + 1,
        rows[i - 1][j - 1] + (same ? 0 : 1),
      );
      final swapped =
          i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1];
      if (swapped) least = math.min(least, rows[i - 2][j - 2] + 1);
      rows[i][j] = least;
    }
  }
  return rows[a.length][b.length];
}
