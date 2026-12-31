/// A space at which no line ends, U+00A0.
const noBreakSpace = '\u00A0';

/// A number and the short word after it: "36 dk", "30. Dezember", "1er mars", "12 %". A long word may
/// go to the next line, because "12 Benachrichtigungen" in one piece is wider than some
/// of its places.
final _numberFirst = RegExp(
  r'(\d(?:[.%º]|er)?) (?=\p{L}{1,10}(?!\p{L})|%)',
  unicode: true,
);

/// Keeps every number of [text] on one line with the word that belongs to it.
///
/// The texts of `l10n/` and everything from `FbFormat` have been through this. In a test
/// `find.text('5 dk önce')` finds them all the same.
String glue(String text) =>
    text.replaceAllMapped(_numberFirst, (m) => '${m[1]}$noBreakSpace');

/// The same for an ICU message, in which the arguments [numbers] stand for numbers.
String glueMessage(String message, Iterable<String> numbers) {
  final glued = glue(message);
  if (numbers.isEmpty) return glued;
  return glued.replaceAllMapped(
    RegExp(
      '(\\{(?:${numbers.join('|')})\\}[.%]?) (?=\\p{L}{1,10}(?!\\p{L})|%)',
      unicode: true,
    ),
    (m) => '${m[1]}$noBreakSpace',
  );
}

/// The day and its month: "December 30", "30 de diciembre". What stands before a day that
/// has its month behind it is the weekday, "mercredi 30 décembre", and there a line may
/// end: all three in one piece are wider than a heading in large text.
final _monthFirst = RegExp(
  '(\\p{L}\\.?) (?=\\d{1,2}(?!\\d)(?!(?:[.º]|er)?[ $noBreakSpace]\\p{L}))',
  unicode: true,
);
final _dayOfMonth = RegExp(
  '(\\dº?${noBreakSpace}de) (?=\\p{L})',
  unicode: true,
);

/// [glue] for a date, where the word may stand on either side of the number.
String glueDate(String date) => glue(date)
    .replaceAllMapped(_dayOfMonth, (m) => '${m[1]}$noBreakSpace')
    .replaceAllMapped(_monthFirst, (m) => '${m[1]}$noBreakSpace');
