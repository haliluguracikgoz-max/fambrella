import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the family calls me. Closes when it is saved, and says below the field why it was
/// not.
class NameSheet extends ConsumerStatefulWidget {
  const NameSheet(this.name, {super.key});

  final String? name;

  @override
  ConsumerState<NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends ConsumerState<NameSheet> {
  late final _typed = TextEditingController(text: widget.name);
  bool _isBusy = false;
  String? _problem;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _typed.text.trim();
    if (name.isEmpty || _isBusy) return;
    if (name == widget.name) return Navigator.of(context).pop();
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await ref.read(sessionProvider.notifier).updateMe({'displayName': name});
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (e) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _problem = e.text(context.l10n);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.settingsNameTitle,
      actions: [
        ValueListenableBuilder(
          valueListenable: _typed,
          builder: (context, typed, _) => FbButton(
            l10n.coreSave,
            busy: _isBusy,
            onPressed: typed.text.trim().isEmpty ? null : _save,
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _typed,
            spokenLabel: l10n.settingsNameTitle,
            error: _problem,
            autofocus: true,
            maxLength: 40,
            autofillHints: const [AutofillHints.givenName],
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _save(),
          ),
        ),
      ],
    );
  }
}
