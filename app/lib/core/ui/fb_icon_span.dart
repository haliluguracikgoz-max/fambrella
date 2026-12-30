import 'package:flutter/widgets.dart';

/// A small icon behind the last word of a title: "Yılmaz ailesi ⌄". It is a letter of the
/// icon font, so it never stands alone on a line, as an icon in a `WidgetSpan` does.
TextSpan fbIconSpan(
  BuildContext context,
  IconData icon, {
  double size = 20,
  Color? color,
}) {
  // Icons keep their size next to large text.
  final scaled = MediaQuery.textScalerOf(context).scale(size);
  // As a letter it runs from left to right, and in Arabic it would jump in front of a
  // Latin name. The mark keeps it behind.
  final mark = Directionality.of(context) == TextDirection.rtl ? '\u200f' : '';
  return TextSpan(
    children: [
      TextSpan(text: '$mark\u00a0', style: const TextStyle(letterSpacing: 2)),
      TextSpan(
        text: String.fromCharCode(icon.codePoint),
        semanticsLabel: '',
        style: TextStyle(
          fontFamily: icon.fontFamily,
          fontSize: size * size / scaled,
          fontWeight: FontWeight.normal,
          color: color,
        ),
      ),
    ],
  );
}
