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
  return TextSpan(
    children: [
      const TextSpan(text: '\u00a0', style: TextStyle(letterSpacing: 2)),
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
