import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The seven languages, each in its own words. The choice applies at once: to the
/// screens, to the native side and, for somebody who is signed in, to what the server
/// writes.
Future<void> chooseLanguage(BuildContext context) => showFbSheet<void>(
  context,
  builder: (_) => Consumer(
    builder: (context, ref, _) {
      final now = ref.watch(languageProvider);
      return FbSheet(
        title: context.l10n.settingsLanguage,
        children: [
          for (final language in FbLanguage.values)
            FbChoiceRow(
              title: language.nativeName,
              selected: language == now,
              onTap: () {
                unawaited(ref.read(languageProvider.notifier).choose(language));
                Navigator.of(context).pop();
              },
            ),
        ],
      );
    },
  ),
);
