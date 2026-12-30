import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/ui/fb_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// A telephone number, typed the way people are used to. As soon as it makes sense, the
/// line below says what will be dialled: "+90 555 000 00 01".
///
/// ```dart
/// FbPhoneField(
///   controller: _phone,
///   countryCode: ref.watch(phoneCodeProvider(memberId)),
///   problem: _problem,
/// )
/// ```
///
/// When somebody presses the button, `PhoneNumber.read(_phone.text, countryCode: …)`
/// gives the number, or null; then `PhoneNumber.problemOf` says why, and the field says
/// it in words. A number that only looks odd can be saved: the line below asks to look
/// again as soon as the field is left.
class FbPhoneField extends StatefulWidget {
  const FbPhoneField({
    required this.controller,
    required this.countryCode,
    this.focusNode,
    this.label,
    this.hint,
    this.problem,
    this.textInputAction,
    this.onSubmitted,
    this.autofocus = false,
    this.enabled = true,
    super.key,
  });

  final TextEditingController controller;

  /// Of numbers without a "+". Null when nobody knows.
  final String? countryCode;
  final FocusNode? focusNode;

  /// Above the field. Without it the empty field says what belongs into it.
  final String? label;

  /// "Telefon numarası" when there is no [label].
  final String? hint;

  /// Only after somebody has pressed the button, never while they type.
  final PhoneProblem? problem;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;
  final bool autofocus;
  final bool enabled;

  @override
  State<FbPhoneField> createState() => _FbPhoneFieldState();
}

class _FbPhoneFieldState extends State<FbPhoneField> {
  FocusNode? _ownFocus;
  FocusNode get _focus => widget.focusNode ?? (_ownFocus ??= FocusNode());

  @override
  void dispose() {
    _ownFocus?.dispose();
    super.dispose();
  }

  /// What will be dialled, and what we know about it.
  String? _below(BuildContext context) {
    final typed = widget.controller.text;
    final number = PhoneNumber.read(typed, countryCode: widget.countryCode);
    if (number == null) return null;
    final dialled = context.format.isolate('$number');
    // Half a number is not wrong as long as somebody types.
    if (number.seemsWrong && !_focus.hasFocus) {
      return context.l10n.phoneCheck(number: dialled);
    }
    if (number.getsNoSms) return context.l10n.phoneCallsOnly(number: dialled);
    return typed.trim() == '$number' ? null : dialled;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return ListenableBuilder(
      listenable: Listenable.merge([widget.controller, _focus]),
      builder: (context, _) => FbTextField(
        controller: widget.controller,
        focusNode: _focus,
        label: widget.label,
        hint: widget.hint ?? (widget.label == null ? l10n.phoneLabel : null),
        spokenLabel: l10n.phoneLabel,
        helper: _below(context),
        error: switch (widget.problem) {
          null || PhoneProblem.empty => null,
          PhoneProblem.short => l10n.phoneShort,
          PhoneProblem.noCountry => l10n.phoneNoCountry(
            example: context.format.isolate('+90'),
          ),
          PhoneProblem.tooFew => l10n.phoneTooFew,
          PhoneProblem.tooMany => l10n.phoneTooMany,
        },
        keyboardType: TextInputType.phone,
        textInputAction: widget.textInputAction,
        textCapitalization: TextCapitalization.none,
        textDirection: TextDirection.ltr,
        autofillHints: const [AutofillHints.telephoneNumber],
        inputFormatters: [LengthLimitingTextInputFormatter(40)],
        onSubmitted: widget.onSubmitted,
        autofocus: widget.autofocus,
        enabled: widget.enabled,
      ),
    );
  }
}
