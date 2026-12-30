import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// "2,5" and "2.5", also from an Arabic keyboard. Null when it is no number that counts.
double? readNumber(String text, {required double min, required double max}) {
  final typed = double.tryParse(
    westernDigits(text).replaceAll(RegExp('[,٫]'), '.'),
  );
  return typed != null && typed >= min && typed <= max ? typed : null;
}

List<TextInputFormatter> numberFormatters({required bool isWhole}) => [
  FilteringTextInputFormatter.allow(
    RegExp(isWhole ? r'[\d٠-٩۰-۹]' : r'[\d٠-٩۰-۹.,٫]'),
  ),
  LengthLimitingTextInputFormatter(6),
];

/// A small number between minus and plus. It can also be typed.
class CountField extends StatefulWidget {
  const CountField({
    required this.label,
    required this.value,
    required this.onChanged,
    this.step = 1,
    this.min = 1,
    this.max = 9999,
    this.isWhole = true,
    super.key,
  });

  /// For screen readers.
  final String label;

  /// Null while nothing is in it.
  final double? value;

  /// Null when what stands there is no number that counts.
  final ValueChanged<double?> onChanged;
  final double step;
  final double min;
  final double max;
  final bool isWhole;

  @override
  State<CountField> createState() => _CountFieldState();
}

class _CountFieldState extends State<CountField> {
  final _text = TextEditingController();
  late double? _value = widget.value;
  bool _isWritten = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_isWritten) return;
    _isWritten = true;
    _write();
  }

  @override
  void didUpdateWidget(CountField old) {
    super.didUpdateWidget(old);
    if (widget.value == _value) return;
    _value = widget.value;
    _write();
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _write() {
    final value = _value;
    final text = value == null ? '' : context.format.number(value);
    _text.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }

  void _onText(String text) {
    _value = readNumber(text, min: widget.min, max: widget.max);
    widget.onChanged(_value);
    setState(() {});
  }

  /// From 5 a step of a half leads to 5½, from 5.2 to the next step.
  void _go(int direction) {
    final step = widget.step;
    final from = _value ?? (direction > 0 ? widget.min - step : widget.min);
    final next = direction > 0
        ? ((from / step).floor() + 1) * step
        : ((from / step).ceil() - 1) * step;
    _value = next.clamp(widget.min, widget.max);
    _write();
    widget.onChanged(_value);
    HapticFeedback.selectionClick();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    final style = context.type.title.tabular;
    final value = _value;
    return Padding(
      padding: FbSpace.page,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.ground,
          borderRadius: FbRadius.buttonAll,
        ),
        child: Row(
          children: [
            FbIconButton(
              FbIcons.minus,
              label: l10n.medsLess,
              onPressed: value == null || value > widget.min
                  ? () => _go(-1)
                  : null,
            ),
            Expanded(
              child: Semantics(
                label: widget.label,
                child: TextField(
                  controller: _text,
                  onChanged: _onText,
                  keyboardType: TextInputType.numberWithOptions(
                    decimal: !widget.isWhole,
                  ),
                  inputFormatters: numberFormatters(isWhole: widget.isWhole),
                  textAlign: TextAlign.center,
                  style: style,
                  cursorColor: c.rain,
                  cursorWidth: 2,
                  decoration: InputDecoration.collapsed(
                    hintText: '0',
                    hintStyle: style.tinted(c.inkSoft),
                  ).copyWith(contentPadding: const EdgeInsets.all(12)),
                ),
              ),
            ),
            FbIconButton(
              FbIcons.plus,
              label: l10n.medsMore,
              onPressed: value == null || value < widget.max
                  ? () => _go(1)
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}
