import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The title of a page or a sheet, typed where the title stands and in its size.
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

  @override
  Widget build(BuildContext context) {
    final style = context.type.title;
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
      cursorHeight: 28 * context.textScale,
      decoration: InputDecoration.collapsed(
        hintText: hint,
        hintStyle: style.tinted(context.colors.inkSoft),
      ),
    );
  }
}
