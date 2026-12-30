import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/settings/data/support.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Answers on our website, and writing to us.
class HelpPage extends ConsumerWidget {
  const HelpPage({super.key});

  Future<void> _write(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    var isOpen = false;
    try {
      isOpen = await writeToSupport(ref, subject: l10n.settingsHelpSubject);
    } on Exception {
      // Some phones throw instead of saying no.
    }
    if (isOpen || !context.mounted) return;
    await Clipboard.setData(const ClipboardData(text: supportAddress));
    if (context.mounted) showFbToast(context, l10n.settingsHelpNoMail);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final number = ref.watch(emergencyNumberProvider).valueOrNull;
    return FbPage(
      title: l10n.settingsHelpTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.bookOpen,
                title: l10n.settingsHelpAnswers,
                onTap: () => unawaited(
                  ref.read(openLegalPageProvider)(LegalPage.help),
                ),
              ),
              FbRow(
                icon: FbIcons.envelopeSimple,
                title: l10n.settingsHelpWrite,
                subtitle: context.format.address(supportAddress),
                onTap: () => unawaited(_write(context, ref)),
              ),
            ],
          ),
          if (number != null)
            PageNote(
              l10n.settingsHelpUrgent(number: context.format.isolate(number)),
            ),
        ],
      ),
    );
  }
}
