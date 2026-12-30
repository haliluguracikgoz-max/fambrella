final _otherDigits = RegExp('[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]');

/// Digits from an Arabic, Persian or full-width keyboard as the western ones that the
/// whole app shows and the server expects: "٤٢" becomes "42". For every field that
/// takes a number.
String westernDigits(String text) => text.replaceAllMapped(
  _otherDigits,
  // All of these rows start at a multiple of 16 in Unicode, with the zero first.
  (match) => '${match[0]!.codeUnitAt(0) & 0xF}',
);
