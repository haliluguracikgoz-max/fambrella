import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The title of a page or a sheet, typed where the title stands and in its size. Like
/// every title it gets smaller before a single long word would break.
class TitleField extends StatelessWidget {
  const TitleField({
    required this.controller,
    required this.hint,
    required this.maxLength,
    required this.onChanged,
    this.autofocus = false,
    super.key,
  });

  final TextEditingController controller;
  final String hint;
  final int maxLength;
  final ValueChanged<String> onChanged;
  final bool autofocus;

  /// What a field keeps free at the end of a line for the cursor.
  static const _cursor = 4.0;

  /// How much smaller the title gets until its longest word fits into [width].
  double _shrink(BuildContext context, String text, double width) {
    final widest = [
      1.0,
      for (final word in text.split(RegExp(r'\s')))
        widthOf(context, word, context.type.title),
    ].reduce(math.max);
    return math.min(1, (width - _cursor) / widest);
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) => ValueListenableBuilder(
      valueListenable: controller,
      builder: (context, typed, _) {
        final shrink = _shrink(context, typed.text, space.maxWidth);
        final title = context.type.title;
        final style = title.copyWith(fontSize: title.fontSize! * shrink);
        return TextField(
          controller: controller,
          onChanged: onChanged,
          autofocus: autofocus,
          // Long words go on in the next line, but nobody types one.
          maxLines: null,
          keyboardType: TextInputType.text,
          textInputAction: TextInputAction.done,
          textCapitalization: TextCapitalization.sentences,
          inputFormatters: [
            FilteringTextInputFormatter.singleLineFormatter,
            LengthLimitingTextInputFormatter(maxLength),
          ],
          style: style,
          cursorColor: context.colors.rain,
          cursorHeight: 28 * context.textScale * shrink,
          decoration: InputDecoration.collapsed(
            hintText: hint,
            hintStyle: style.tinted(context.colors.inkSoft),
            // A question of two lines leaves no empty one below a short title.
            maintainHintSize: false,
          ),
        );
      },
    ),
  );
}
