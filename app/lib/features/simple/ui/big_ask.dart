import 'package:fambrella/features/simple/ui/big_steady.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks on a page of its own before help is called. Going back means no.
Future<bool> askForHelp(BuildContext context) async =>
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (context) {
          final l10n = context.l10n;
          void answer({required bool yes}) => Navigator.of(context).pop(yes);
          return BigSteady(
            child: FbAlertPage(
              tone: FbAlertTone.question,
              top: const Icon(FbIcons.siren, size: 72),
              title: l10n.simpleHelpAsk,
              line: l10n.simpleHelpAskLine,
              actions: [
                FbButton.emergency(
                  l10n.simpleHelpYes,
                  tall: true,
                  onPressed: () => answer(yes: true),
                ),
                FbButton.outline(
                  l10n.simpleHelpNo,
                  tall: true,
                  onPressed: () => answer(yes: false),
                ),
              ],
            ),
          );
        },
      ),
    ) ??
    false;
