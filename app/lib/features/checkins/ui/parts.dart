import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "İyiyim" to [question], or to the whole family: whether the server has it. Null when it
/// refused it, and then [context] has shown why.
Future<bool?> sayOk(
  BuildContext context,
  WidgetRef ref, {
  Checkin? question,
  String? note,
}) async {
  try {
    return await ref
        .read(checkinActionsProvider)
        .sayOk(question: question, note: note);
  } on ApiError catch (error) {
    if (context.mounted) showFbToast(context, error.text(context.l10n));
    return null;
  }
}

/// What has become of an "İyiyim", in a line at the bottom.
void sayWhoHeard(BuildContext context, String words, {required bool isThere}) =>
    showFbToast(context, words, icon: isThere ? FbIcons.check : FbIcons.clock);
