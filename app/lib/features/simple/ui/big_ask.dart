import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks on a page of its own before help is called. Going back means no.
Future<bool> askForHelp(BuildContext context) async =>
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => const _HelpQuestion(),
      ),
    ) ??
    false;

class _HelpQuestion extends ConsumerStatefulWidget {
  const _HelpQuestion();

  @override
  ConsumerState<_HelpQuestion> createState() => _HelpQuestionState();
}

class _HelpQuestionState extends ConsumerState<_HelpQuestion> {
  @override
  void initState() {
    super.initState();
    FbUndisturbed.begin();
  }

  @override
  void dispose() {
    FbUndisturbed.end();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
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
