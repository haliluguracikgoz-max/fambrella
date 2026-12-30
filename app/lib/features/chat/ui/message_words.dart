import 'package:fambrella/modules/modules.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// A piece of a message. One with a [link] can be tapped.
typedef Piece = ({String text, Uri? link});

/// Addresses of pages, of people, and phone numbers. Nothing that only looks a little
/// like one: a wrong link is worse than none.
final _found = RegExp(
  r'(?<![\p{L}\p{N}@._/+-])(?:'
  r'(?<web>https?://\S+)'
  r'|(?<site>www\.\S+|(?:[a-z\d-]+\.)+(?:com|net|org|edu|gov|info|online|app)'
  r'(?:\.[a-z]{2})?(?![\p{L}\p{N}-])(?:/\S*)?)'
  r'|(?<mail>[\p{L}\d._+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+)'
  // A date can look like a phone number, a phone number never like a date.
  r'|(?<phone>(?!\d\d-\d\d-)(?:\+|0)(?:[ ()-]{0,2}\d){8,14}(?![\p{L}\p{N}]|[.:,]\d))'
  ')',
  caseSensitive: false,
  unicode: true,
);

/// Cuts a message into plain words and what one can tap.
List<Piece> piecesOf(String text) {
  final pieces = <Piece>[];
  var at = 0;
  void plainUntil(int end) {
    if (end > at) pieces.add((text: text.substring(at, end), link: null));
    at = end;
  }

  for (final match in _found.allMatches(text)) {
    final found = _withoutPunctuation(match[0]!);
    final link = match.namedGroup('mail') != null
        ? Uri(scheme: 'mailto', path: found)
        : match.namedGroup('phone') != null
        ? Uri(scheme: 'tel', path: found.replaceAll(RegExp(r'[^\d+]'), ''))
        : Uri.tryParse(
            // check:ignore what somebody has written, not an address of ours
            match.namedGroup('web') != null ? found : 'https://$found',
          );
    if (link == null) continue;
    plainUntil(match.start);
    pieces.add((text: found, link: link));
    at = match.start + found.length;
  }
  plainUntil(text.length);
  return pieces;
}

/// The full stop behind an address belongs to the sentence.
String _withoutPunctuation(String found) {
  var end = found.length;
  while (end > 0) {
    final last = found[end - 1];
    final closes = last == ')' && found.substring(0, end).contains('(');
    if (closes || !'.,;:!?)]\'"”’»…'.contains(last)) break;
    end--;
  }
  return found.substring(0, end);
}

final _letter = RegExp(r'\p{L}', unicode: true);
final _rightToLeft = RegExp('[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]');

/// A message runs the way its first letter does, whatever the language of the app is.
/// Without letters it runs like everything [around] it.
TextDirection directionOf(String text, TextDirection around) =>
    switch (_letter.firstMatch(text)?[0]) {
      null => around,
      final letter when _rightToLeft.hasMatch(letter) => TextDirection.rtl,
      _ => TextDirection.ltr,
    };

final _emoji = RegExp(
  r'^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F'
  r'|[\u{1F1E6}-\u{1F1FF}]{2}|[\d#*]\uFE0F?\u20E3)',
  unicode: true,
);

/// One to three emoji and nothing else. They are shown large and without a bubble.
bool isOnlyEmoji(String text) {
  final signs = text.characters.where((sign) => sign.trim().isNotEmpty);
  return signs.isNotEmpty && signs.length <= 3 && signs.every(_emoji.hasMatch);
}

/// The words of a message. Links, e-mail addresses and phone numbers are underlined.
class MessageWords extends StatefulWidget {
  const MessageWords(this.text, {required this.style, super.key});

  final String text;
  final TextStyle style;

  @override
  State<MessageWords> createState() => _MessageWordsState();
}

class _MessageWordsState extends State<MessageWords> {
  late List<Piece> _pieces;
  final _taps = <Uri, TapGestureRecognizer>{};

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void didUpdateWidget(MessageWords oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.text != widget.text) _read();
  }

  @override
  void dispose() {
    _forget();
    super.dispose();
  }

  void _read() {
    _forget();
    _pieces = piecesOf(widget.text);
    for (final (text: _, :link) in _pieces) {
      if (link == null) continue;
      _taps[link] = TapGestureRecognizer()..onTap = () => _open(link);
    }
  }

  void _forget() {
    for (final tap in _taps.values) {
      tap.dispose();
    }
    _taps.clear();
  }

  Future<void> _open(Uri link) =>
      quietly(() => launchUrl(link, mode: LaunchMode.externalApplication));

  @override
  Widget build(BuildContext context) {
    final direction = directionOf(widget.text, Directionality.of(context));
    return Text.rich(
      TextSpan(
        children: [
          for (final (:text, :link) in _pieces)
            if (link == null)
              TextSpan(text: text)
            else
              TextSpan(
                // Between Arabic words the groups of a number would change places.
                text: direction == TextDirection.rtl
                    ? '\u2066$text\u2069'
                    : text,
                recognizer: _taps[link],
                style: TextStyle(
                  decoration: TextDecoration.underline,
                  decorationColor: widget.style.color,
                ),
              ),
        ],
      ),
      style: widget.style,
      textDirection: direction,
      // The bubble is as wide as its longest line.
      textWidthBasis: TextWidthBasis.longestLine,
    );
  }
}
