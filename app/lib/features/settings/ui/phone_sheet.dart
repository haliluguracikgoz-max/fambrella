import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// On which number the family calls me. Left empty, there is none any more.
class PhoneSheet extends ConsumerStatefulWidget {
  const PhoneSheet(this.phone, {super.key});

  final PhoneNumber? phone;

  @override
  ConsumerState<PhoneSheet> createState() => _PhoneSheetState();
}

class _PhoneSheetState extends ConsumerState<PhoneSheet> {
  late final _typed = TextEditingController(text: widget.phone?.toString());
  final _focus = FocusNode();
  PhoneProblem? _problem;

  /// Looked odd when the button was pressed. Pressed again it is meant.
  PhoneNumber? _odd;
  bool _isBusy = false;
  String? _refusal;

  @override
  void initState() {
    super.initState();
    _typed.addListener(() {
      if (_problem != null) setState(() => _problem = null);
    });
  }

  @override
  void dispose() {
    _typed.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _save(String? countryCode) async {
    if (_isBusy) return;
    final typed = _typed.text.trim();
    final phone = PhoneNumber.read(typed, countryCode: countryCode);
    if (phone == null && typed.isNotEmpty) {
      setState(
        () => _problem = PhoneNumber.problemOf(typed, countryCode: countryCode),
      );
      return _focus.requestFocus();
    }
    if (phone != null && phone.seemsWrong && phone != _odd) {
      // The line below the field asks to look again as soon as nobody types.
      _odd = phone;
      return _focus.unfocus();
    }
    if (phone == widget.phone) return Navigator.of(context).pop();
    setState(() {
      _isBusy = true;
      _refusal = null;
    });
    try {
      await ref.read(sessionProvider.notifier).updateMe({
        'phone': phone?.dialled,
      });
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (e) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _refusal = e.text(context.l10n);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final code = ref.watch(phoneCodeProvider(ref.watch(meProvider)?.id ?? ''));
    return FbSheet(
      title: l10n.settingsPhoneTitle,
      actions: [
        if (_refusal case final refusal?) Problem(refusal),
        ValueListenableBuilder(
          valueListenable: _typed,
          builder: (context, typed, _) => FbButton(
            l10n.coreSave,
            busy: _isBusy,
            onPressed: typed.text.trim().isEmpty && widget.phone == null
                ? null
                : () => _save(code),
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbPhoneField(
            controller: _typed,
            focusNode: _focus,
            countryCode: code,
            problem: _problem,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _save(code),
          ),
        ),
      ],
    );
  }
}
