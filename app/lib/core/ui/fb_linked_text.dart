import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

/// A sentence with links in it: `By starting you accept the <terms>Terms of Use</terms>.`
/// The translation decides where they stand.
class LinkedText extends StatefulWidget {
  const LinkedText(this.text, {this.links = const {}, this.style, super.key});

  final String text;

  /// What happens, by the name of the tag.
  final Map<String, VoidCallback> links;
  final TextStyle? style;

  @override
  State<LinkedText> createState() => _LinkedTextState();
}

class _LinkedTextState extends State<LinkedText> {
  static final _link = RegExp(r'<(\w+)>(.*?)</\1>');

  final _taps = <String, TapGestureRecognizer>{};

  TapGestureRecognizer _tapOn(String name) => _taps.putIfAbsent(
    name,
    () => TapGestureRecognizer()..onTap = () => widget.links[name]?.call(),
  );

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
            recognizer: _tapOn(match[1]!),
            style: TextStyle(
              color: context.colors.rain,
              fontWeight: FontWeight.w600,
            ),
          ),
        );
      end = match.end;
    }
    spans.add(TextSpan(text: widget.text.substring(end)));
    return FbWholeWords(
      child: Text.rich(TextSpan(children: spans), style: widget.style),
    );
  }
}

/// The one line below a field. With a single link the whole line can be pressed, because
/// a word is too small for many fingers.
class LinkedLine extends StatelessWidget {
  const LinkedLine(this.text, {this.links = const {}, this.color, super.key});

  final String text;
  final Map<String, VoidCallback> links;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final line = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: FbSize.touch),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        heightFactor: 1,
        child: LinkedText(
          text,
          links: links,
          style: context.type.body.tabular.tinted(
            color ?? context.colors.inkSoft,
          ),
        ),
      ),
    );
    return Semantics(
      container: true,
      liveRegion: links.isNotEmpty || color != null,
      child: links.length == 1
          ? GestureDetector(
              behavior: HitTestBehavior.opaque,
              excludeFromSemantics: true,
              onTap: links.values.single,
              child: line,
            )
          : line,
    );
  }
}
