import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks on a page of its own before help is called. Going back means no.
Future<bool> askForHelp(BuildContext context) async {
  final isMeant = await FbUndisturbed.during(
    () => Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => const _HelpQuestion(),
      ),
    ),
  );
  return isMeant ?? false;
}

class _HelpQuestion extends ConsumerWidget {
  const _HelpQuestion();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    return FbSteady(
      child: FbAlertPage(
        tone: FbAlertTone.question,
        top: const Icon(FbIcons.siren, size: 72),
        title: l10n.simpleHelpAsk,
        line: l10n.simpleHelpAskLine(number: context.format.isolate(number)),
        actions: [
          FbButton.emergency(
            l10n.simpleHelp,
            tall: true,
            onPressed: () => Navigator.pop(context, true),
          ),
          FbButton.outline(
            l10n.coreCancel,
            tall: true,
            onPressed: () => Navigator.pop(context, false),
          ),
        ],
      ),
    );
  }
}
