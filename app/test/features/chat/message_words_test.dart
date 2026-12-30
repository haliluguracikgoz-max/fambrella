import 'package:fambrella/features/chat/ui/message_words.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

/// Everything one can tap, as the address it opens.
List<String> linksIn(String text) => [
  for (final piece in piecesOf(text))
    if (piece.link case final link?) '$link',
];

void main() {
  test('nothing of a message is lost when it is cut', () {
    for (final text in [
      '',
      'Akşama mantı var',
      'Bak: https://example.com/a?b=1, sonra ara +90 555 000 00 01.',
      'a@example.com',
      '(www.example.com)',
    ]) {
      expect([for (final piece in piecesOf(text)) piece.text].join(), text);
    }
  });

  test('pages are found, with and without the beginning', () {
    expect(linksIn('https://example.com/okul?sinif=8'), [
      'https://example.com/okul?sinif=8',
    ]);
    expect(linksIn('www.example.com'), ['https://www.example.com']);
    expect(linksIn('example.com.tr/menu var'), ['https://example.com.tr/menu']);
  });

  test('the full stop belongs to the sentence, not to the address', () {
    expect(linksIn('Adres example.com.'), ['https://example.com']);
    expect(linksIn('(https://example.com/a)'), ['https://example.com/a']);
    expect(linksIn('https://example.com/a_(b)'), ['https://example.com/a_(b)']);
  });

  test('phone numbers can be called, dates and prices cannot', () {
    expect(linksIn('Ara: +90 555 000 00 01'), ['tel:+905550000001']);
    expect(linksIn('0555 000 00 02 numaram'), ['tel:05550000002']);
    expect(linksIn('0(555)000-00-03'), ['tel:05550000003']);
    for (final text in [
      '30.12.2026 09:41',
      '01-02-2026 14:30',
      '1.250.000 TL',
      '09:41',
      'Oda 0101',
      'Kod 123456',
    ]) {
      expect(linksIn(text), isEmpty, reason: text);
    }
  });

  test('an e-mail address opens the mail, not a page', () {
    expect(linksIn('Yaz: zeynep@example.com'), ['mailto:zeynep@example.com']);
  });

  test('ordinary words are not links', () {
    for (final text in ['geldim.sonra ararım', 'saat 5.te', 'v1.2.3', 'e.g.']) {
      expect(linksIn(text), isEmpty, reason: text);
    }
  });

  test('a message runs the way its first letter does', () {
    const ltr = TextDirection.ltr;
    const rtl = TextDirection.rtl;
    expect(directionOf('Merhaba', rtl), ltr);
    expect(directionOf('مرحبا Ayşe', ltr), rtl);
    expect(directionOf('5. الطابق', ltr), rtl);
    expect(directionOf('\u{1F600} Ayşe مرحبا', rtl), ltr);
    // No letter at all: like everything around it.
    expect(directionOf('12:30', rtl), rtl);
    expect(directionOf('', ltr), ltr);
  });

  test('up to three emoji alone are shown large', () {
    for (final text in [
      '\u{1F600}',
      '\u{2764}\u{FE0F}',
      '\u{1F44D}\u{1F3FD} \u{1F389}',
      '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}',
      '\u{1F1F9}\u{1F1F7}',
    ]) {
      expect(isOnlyEmoji(text), isTrue, reason: text);
    }
    for (final text in [
      '',
      ' ',
      '5',
      'ok \u{1F600}',
      '\u{1F600}\u{1F600}\u{1F600}\u{1F600}',
    ]) {
      expect(isOnlyEmoji(text), isFalse, reason: text);
    }
  });
}
