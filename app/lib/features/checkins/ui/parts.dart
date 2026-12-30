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
    if (context.mounted && !_callsForHelp(context)) {
      showFbToast(context, error.text(context.l10n));
    }
    return null;
  }
}

/// What has become of an "İyiyim", in a line at the bottom. Not above a page on which the
/// person calls for help meanwhile: "Ailene haber verildi" would be taken for that.
void sayWhoHeard(BuildContext context, String words, {required bool isThere}) {
  if (_callsForHelp(context)) return;
  showFbToast(context, words, icon: isThere ? FbIcons.check : FbIcons.clock);
}

bool _callsForHelp(BuildContext context) =>
    isEmergencyPage(GoRouter.of(context).state.uri.path);
