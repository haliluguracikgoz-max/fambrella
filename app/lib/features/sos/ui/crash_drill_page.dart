import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the phone does when it believes in a crash, tried without alarming anybody. Loud
/// on purpose, so that nobody hears it for the first time after a real one.
class CrashDrillPage extends ConsumerWidget {
  const CrashDrillPage({super.key});

  Future<void> _start(BuildContext context, WidgetRef ref) async {
    try {
      await ref.read(fbAlertProvider).startCrashCountdown(drill: true);
    } on Exception {
      if (context.mounted) showFbToast(context, context.l10n.coreErrorTitle);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final t = context.type;
    return FbPage(
      title: l10n.sosCrashTitle,
      subtitle: l10n.sosTryBody,
      bottom: FbButton(
        l10n.sosCrashTry,
        onPressed: () => unawaited(_start(context, ref)),
      ),
      body: Padding(
        padding: FbSpace.page,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 12,
          children: [
            Text(l10n.sosCrashRings, style: t.body),
            Text(l10n.sosCrashAnswers, style: t.body),
          ],
        ),
      ),
    );
  }
}
