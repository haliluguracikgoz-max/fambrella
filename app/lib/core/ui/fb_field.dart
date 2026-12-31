import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_chip.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_toast.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// A text field with its name above, help below and an error that says what to do.
class FbTextField extends StatefulWidget {
  const FbTextField({
    this.controller,
    this.focusNode,
    this.label,
    this.hint,
    this.helper,
    this.error,
    this.icon,
    this.trailing,
    this.onChanged,
    this.onSubmitted,
    this.keyboardType,
    this.textInputAction,
    this.textCapitalization = TextCapitalization.sentences,
    this.autofillHints,
    this.inputFormatters,
    this.autofocus = false,
    this.enabled = true,
    this.minLines,
    this.maxLines = 1,
    this.maxLength,
    this.textDirection,
    this.spokenLabel,
    super.key,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? label;
  final String? hint;
  final String? helper;

  /// Replaces [helper] and outlines the field.
  final String? error;
  final IconData? icon;
  final Widget? trailing;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final TextCapitalization textCapitalization;
  final Iterable<String>? autofillHints;
  final List<TextInputFormatter>? inputFormatters;
  final bool autofocus;
  final bool enabled;
  final int? minLines;
  final int? maxLines;
  final int? maxLength;

  /// Only for what neither the language nor the keyboard tells. E-mail addresses, phone
  /// numbers and codes stay left to right in Arabic by themselves.
  final TextDirection? textDirection;

  /// When there is no visible [label].
  final String? spokenLabel;

  @override
  State<FbTextField> createState() => _FbTextFieldState();
}

class _FbTextFieldState extends State<FbTextField> {
  static const _typed = [
    TextInputType.emailAddress,
    TextInputType.phone,
    TextInputType.url,
    TextInputType.number,
    TextInputType.visiblePassword,
  ];

  FocusNode? _ownFocus;
  FocusNode get _focus => widget.focusNode ?? (_ownFocus ??= FocusNode());

  @override
  void dispose() {
    _ownFocus?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final error = widget.error;
    final note = error ?? widget.helper;
    final direction =
        widget.textDirection ??
        (_typed.contains(widget.keyboardType) ? TextDirection.ltr : null);
    final field = TextField(
      controller: widget.controller,
      focusNode: _focus,
      onChanged: widget.onChanged,
      onSubmitted: widget.onSubmitted,
      keyboardType: widget.keyboardType,
      textInputAction: widget.textInputAction,
      textCapitalization: widget.textCapitalization,
      autofillHints: widget.autofillHints,
      inputFormatters: widget.inputFormatters,
      autofocus: widget.autofocus,
      enabled: widget.enabled,
      minLines: widget.minLines,
      maxLines: widget.maxLines,
      maxLength: widget.maxLength,
      textDirection: direction,
      textAlign: direction == null || direction == Directionality.of(context)
          ? TextAlign.start
          : TextAlign.end,
      buildCounter:
          (_, {required currentLength, required isFocused, maxLength}) => null,
      style: t.body,
      cursorColor: c.rain,
      cursorWidth: 1.5,
      decoration: InputDecoration.collapsed(
        hintText: widget.hint,
        hintStyle: t.body.tinted(c.inkSoft),
      ),
    );

    return Semantics(
      label: widget.label ?? widget.spokenLabel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (widget.label != null) ...[
            ExcludeSemantics(
              child: FbWholeWords(
                child: Text(widget.label!, style: t.caption.tinted(c.inkSoft)),
              ),
            ),
            const SizedBox(height: 6),
          ],
          ListenableBuilder(
            listenable: _focus,
            builder: (context, child) {
              final focused = _focus.hasFocus;
              return AnimatedContainer(
                duration: FbMotion.fast,
                constraints: const BoxConstraints(minHeight: 52),
                decoration: BoxDecoration(
                  color: widget.enabled ? c.card : c.ground,
                  borderRadius: FbRadius.fieldAll,
                ),
                foregroundDecoration: BoxDecoration(
                  borderRadius: FbRadius.fieldAll,
                  border: Border.all(
                    color: error != null
                        ? c.sosText
                        : focused
                        ? c.rain
                        : c.line,
                    width: focused || error != null ? 2 : 1,
                  ),
                ),
                child: child,
              );
            },
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: widget.enabled ? _focus.requestFocus : null,
              excludeFromSemantics: true,
              child: Row(
                children: [
                  const SizedBox(width: 16),
                  if (widget.icon != null) ...[
                    Icon(widget.icon, size: 20, color: c.inkSoft),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      child: field,
                    ),
                  ),
                  if (widget.trailing != null)
                    widget.trailing!
                  else
                    const SizedBox(width: 16),
                ],
              ),
            ),
          ),
          if (note != null) ...[
            const SizedBox(height: 6),
            Semantics(
              liveRegion: error != null,
              child: FbWholeWords(
                child: Text(
                  note,
                  style: t.caption.tinted(
                    error != null ? c.sosText : c.inkSoft,
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A field that filters a list while typing.
class FbSearchField extends StatefulWidget {
  const FbSearchField({
    required this.onChanged,
    this.hint,
    this.controller,
    super.key,
  });

  final ValueChanged<String> onChanged;
  final String? hint;
  final TextEditingController? controller;

  @override
  State<FbSearchField> createState() => _FbSearchFieldState();
}

class _FbSearchFieldState extends State<FbSearchField> {
  late final _controller = widget.controller ?? TextEditingController();

  @override
  void dispose() {
    if (widget.controller == null) _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FbTextField(
    controller: _controller,
    spokenLabel: context.l10n.coreSearch,
    hint: widget.hint ?? context.l10n.coreSearch,
    icon: FbIcons.magnifyingGlass,
    textCapitalization: TextCapitalization.none,
    textInputAction: TextInputAction.search,
    onChanged: widget.onChanged,
    trailing: ValueListenableBuilder(
      valueListenable: _controller,
      builder: (context, value, _) => value.text.isEmpty
          ? const SizedBox(width: 16)
          : FbIconButton(
              FbIcons.xCircle,
              label: context.l10n.coreClear,
              color: context.colors.inkSoft,
              onPressed: () {
                _controller.clear();
                widget.onChanged('');
              },
            ),
    ),
  );
}

/// The six boxes of a sign-in or join code. Reads left to right in every language and
/// fills itself from the keyboard's suggestion. Whoever comes back from the mail with a
/// copy can paste it as a whole: the code is found in it. The page says below what is
/// wrong and what helps.
class FbCodeField extends StatefulWidget {
  const FbCodeField({
    required this.onCompleted,
    this.onChanged,
    this.controller,
    this.length = 6,
    this.letters = false,
    this.isWrong = false,
    this.enabled = true,
    this.autofocus = true,
    super.key,
  });

  final ValueChanged<String> onCompleted;
  final ValueChanged<String>? onChanged;
  final TextEditingController? controller;
  final int length;

  /// Join codes have letters too; sign-in codes are digits only.
  final bool letters;

  /// The last code was refused: outlines the boxes.
  final bool isWrong;

  /// While the code is being checked nothing changes in the boxes. The keyboard stays,
  /// because a second try may follow.
  final bool enabled;
  final bool autofocus;

  @override
  State<FbCodeField> createState() => _FbCodeFieldState();
}

class _FbCodeFieldState extends State<FbCodeField> {
  late final _controller = widget.controller ?? TextEditingController();
  late final AppLifecycleListener _lifecycle;
  final _focus = FocusNode();
  String _last = '';
  bool _canPaste = false;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onText);
    _lifecycle = AppLifecycleListener(onResume: _lookAtClipboard);
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _controller.removeListener(_onText);
    if (widget.controller == null) _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  static final _inviteLink = RegExp('/i/([0-9A-Za-z]{4,12})');
  static final _inviteCode = RegExp(r'\b[2-9A-HJKMNP-Z]{6}\b');
  static final _sixDigits = RegExp(r'(?<!\d)\d{3}[\s-]?\d{3}(?!\d)');
  static final _notLetters = RegExp('[^0-9A-Z]');
  static final _notDigits = RegExp('[^0-9]');

  /// What belongs into the boxes of everything that was typed or pasted.
  String _codeIn(String text) {
    final western = westernDigits(text);
    final whole = widget.letters
        ? _inviteLink.firstMatch(western)?.group(1) ??
              _inviteCode.firstMatch(western)?.group(0)
        : _sixDigits.firstMatch(western)?.group(0);
    final clean = (whole ?? western).toUpperCase().replaceAll(
      widget.letters ? _notLetters : _notDigits,
      '',
    );
    return clean.length > widget.length
        ? clean.substring(0, widget.length)
        : clean;
  }

  TextEditingValue _onInput(TextEditingValue old, TextEditingValue next) {
    if (!widget.enabled) return old;
    var code = _codeIn(next.text);
    // A whole code pasted behind the first digits replaces them.
    if (next.text.length > old.text.length + 1 &&
        next.text.startsWith(old.text)) {
      final pasted = _codeIn(next.text.substring(old.text.length));
      if (pasted.length == widget.length) code = pasted;
    }
    return TextEditingValue(
      text: code,
      selection: TextSelection.collapsed(offset: code.length),
    );
  }

  void _onText() {
    final text = _controller.text;
    if (text == _last) return;
    _last = text;
    widget.onChanged?.call(text);
    if (text.length == widget.length) widget.onCompleted(text);
  }

  /// Only asks whether there is something. Android tells the person when an app reads it.
  Future<void> _lookAtClipboard() async {
    final has = await Clipboard.hasStrings();
    if (mounted && has != _canPaste) setState(() => _canPaste = has);
  }

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    if (!mounted) return;
    final code = _codeIn(data?.text ?? '');
    setState(() => _canPaste = false);
    if (code.length == widget.length) {
      _controller.text = code;
    } else {
      showFbToast(context, context.l10n.coreNoCodeCopied);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Directionality(
          textDirection: TextDirection.ltr,
          child: Stack(
            children: [
              ExcludeSemantics(
                child: ListenableBuilder(
                  listenable: Listenable.merge([_controller, _focus]),
                  builder: (context, _) {
                    final text = _controller.text;
                    return Row(
                      children: [
                        for (var i = 0; i < widget.length; i++) ...[
                          if (i > 0)
                            SizedBox(width: i == widget.length / 2 ? 16 : 8),
                          Expanded(
                            child: _CodeBox(
                              char: i < text.length ? text[i] : null,
                              active:
                                  _focus.hasFocus &&
                                  (i == text.length ||
                                      i == widget.length - 1 &&
                                          text.length == widget.length),
                              isWrong: widget.isWrong,
                            ),
                          ),
                        ],
                      ],
                    );
                  },
                ),
              ),
              Positioned.fill(
                child: Semantics(
                  label: context.l10n.coreCodeField,
                  child: TextField(
                    controller: _controller,
                    focusNode: _focus,
                    autofocus: widget.autofocus,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    keyboardType: widget.letters
                        ? TextInputType.visiblePassword
                        : TextInputType.number,
                    textCapitalization: TextCapitalization.characters,
                    autocorrect: false,
                    enableSuggestions: false,
                    showCursor: false,
                    selectionControls: _NoHandle(),
                    expands: true,
                    maxLines: null,
                    style: const TextStyle(
                      color: Colors.transparent,
                      fontSize: 1,
                      height: 1,
                    ),
                    decoration: const InputDecoration.collapsed(hintText: null),
                    inputFormatters: [
                      TextInputFormatter.withFunction(_onInput),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        if (_canPaste && widget.enabled) ...[
          const SizedBox(height: 10),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: FbChip(
              icon: FbIcons.clipboardText,
              label: context.l10n.corePaste,
              onTap: _paste,
            ),
          ),
        ],
      ],
    );
  }
}

/// Pasting with a long press works, but no drop hangs below the invisible text.
class _NoHandle extends MaterialTextSelectionControls {
  @override
  Size getHandleSize(double textLineHeight) => Size.zero;

  @override
  Widget buildHandle(
    BuildContext context,
    TextSelectionHandleType type,
    double textLineHeight, [
    VoidCallback? onTap,
  ]) => const SizedBox.shrink();
}

class _CodeBox extends StatelessWidget {
  const _CodeBox({
    required this.char,
    required this.active,
    required this.isWrong,
  });

  final String? char;
  final bool active;
  final bool isWrong;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AnimatedContainer(
      duration: FbMotion.fast,
      height: 60,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: FbRadius.fieldAll,
        border: Border.all(
          color: isWrong
              ? c.sosText
              : active
              ? c.rain
              : c.line,
          width: active || isWrong ? 2 : 1,
        ),
      ),
      child: active && char == null
          ? SizedBox(width: 2, height: 28, child: ColoredBox(color: c.rain))
          : Text(
              char ?? '',
              textScaler: MediaQuery.textScalerOf(
                context,
              ).clamp(maxScaleFactor: 1.3),
              style: context.type.title.tabular,
            ),
    );
  }
}
