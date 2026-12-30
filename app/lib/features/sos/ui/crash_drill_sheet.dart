import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the phone does when it believes in a crash, tried without alarming anybody. Loud
/// on purpose, so that nobody hears it for the first time after a real one.
class CrashDrillSheet extends ConsumerWidget {
  const CrashDrillSheet({super.key});

  Future<void> _start(BuildContext context, WidgetRef ref) async {
    try {
      await ref.read(fbAlertProvider).startCrashCountdown(drill: true);
      if (context.mounted) whenInFront(context, () => context.pop());
    } on Exception {
      if (context.mounted) showFbToast(context, context.l10n.coreErrorTitle);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.sosCrashTitle,
      message: l10n.sosCrashBody,
      actions: [
        FbButton(
          l10n.sosCrashTry,
          onPressed: () => unawaited(_start(context, ref)),
        ),
        FbButton.quiet(
          l10n.coreCancel,
          expand: true,
          onPressed: () => Navigator.of(context).pop(),
        ),
      ],
      children: const [],
    );
  }
}
