import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_toast.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// For a page or a sheet with one button: busy while something is on its way, and the
/// words for an [FbProblem] above the button when it has not arrived.
///
/// ```dart
/// final isDone = await send(() => ref.read(apiProvider).patch(path, changes));
/// if (isDone && mounted) closeFbSheet(context);
/// …
/// if (problem case final problem?) FbProblem(problem),
/// FbButton(l10n.coreSave, busy: isSending, onPressed: _save),
/// ```
mixin FbSending<T extends StatefulWidget> on State<T> {
  bool isSending = false;
  String? problem;

  /// True when it has arrived.
  Future<bool> send(Future<void> Function() call) async {
    if (isSending) return false;
    setState(() {
      isSending = true;
      problem = null;
    });
    try {
      await call();
      return true;
    } on ApiError catch (error) {
      if (mounted) problem = error.text(context.l10n);
      return false;
    } finally {
      if (mounted) setState(() => isSending = false);
    }
  }
}

/// Why the button below it has not done what it says.
class FbProblem extends StatelessWidget {
  const FbProblem(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: FbWholeWords(
      child: Text(
        text,
        style: context.type.caption.tinted(context.colors.sosText),
      ),
    ),
  );
}

/// For what a dialog has asked about already: says in a line at the bottom why it did not
/// work. True when it has arrived.
Future<bool> sendOrSay(
  BuildContext context,
  Future<void> Function() call,
) async {
  try {
    await call();
    return true;
  } on ApiError catch (error) {
    if (context.mounted) showFbToast(context, error.text(context.l10n));
    return false;
  }
}
