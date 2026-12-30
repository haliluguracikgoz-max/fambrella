import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One question, one field. Closes when the answer is saved, and says below the field why
/// it was not.
class AnswerSheet extends StatefulWidget {
  const AnswerSheet({
    required this.title,
    required this.answer,
    required this.onSave,
    this.maxLength,
    this.autofillHints,
    super.key,
  });

  final String title;

  /// What stands there so far.
  final String answer;
  final Future<void> Function(String answer) onSave;
  final int? maxLength;
  final Iterable<String>? autofillHints;

  @override
  State<AnswerSheet> createState() => _AnswerSheetState();
}

class _AnswerSheetState extends State<AnswerSheet> {
  late final _answer = TextEditingController(text: widget.answer);
  bool _busy = false;
  String? _problem;

  @override
  void dispose() {
    _answer.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final answer = _answer.text.trim();
    if (answer.isEmpty || _busy) return;
    if (answer == widget.answer) return Navigator.of(context).pop();
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      await widget.onSave(answer);
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _problem = e.text(context.l10n);
      });
    }
  }

  @override
  Widget build(BuildContext context) => FbSheet(
    title: widget.title,
    actions: [
      ValueListenableBuilder(
        valueListenable: _answer,
        builder: (context, typed, _) => FbButton(
          context.l10n.coreSave,
          busy: _busy,
          onPressed: typed.text.trim().isEmpty ? null : _save,
        ),
      ),
    ],
    children: [
      Padding(
        padding: FbSpace.page,
        child: FbTextField(
          controller: _answer,
          spokenLabel: widget.title,
          error: _problem,
          autofocus: true,
          maxLength: widget.maxLength,
          autofillHints: widget.autofillHints,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _save(),
        ),
      ),
    ],
  );
}
