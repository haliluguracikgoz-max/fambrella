import 'package:fambrella/modules/modules.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

/// A sentence with links in it: `By continuing you accept the <terms>terms</terms>.`
/// The translation decides where they stand.
class LinkedText extends StatefulWidget {
  const LinkedText(this.text, {required this.links, this.style, super.key});

  final String text;

  /// What happens, by the name of the tag.
  final Map<String, VoidCallback> links;
  final TextStyle? style;

  @override
  State<LinkedText> createState() => _LinkedTextState();
}

class _LinkedTextState extends State<LinkedText> {
  static final _link = RegExp(r'<(\w+)>(.*?)</\1>');

  late final _taps = {
    for (final name in widget.links.keys)
      name: TapGestureRecognizer()..onTap = () => widget.links[name]!(),
  };

  @override
  void dispose() {
    for (final tap in _taps.values) {
      tap.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final spans = <InlineSpan>[];
    var end = 0;
    for (final match in _link.allMatches(widget.text)) {
      spans
        ..add(TextSpan(text: widget.text.substring(end, match.start)))
        ..add(
          TextSpan(
            text: match[2],
            recognizer: _taps[match[1]],
            style: TextStyle(
              color: context.colors.rain,
              fontWeight: FontWeight.w600,
            ),
          ),
        );
      end = match.end;
    }
    spans.add(TextSpan(text: widget.text.substring(end)));
    return Text.rich(TextSpan(children: spans), style: widget.style);
  }
}
