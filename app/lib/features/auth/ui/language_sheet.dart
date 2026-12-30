import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The seven languages, each in its own words.
Future<void> showLanguageSheet(BuildContext context) => showFbSheet<void>(
  context,
  builder: (_) => Consumer(
    builder: (context, ref, _) => FbSheet(
      title: context.l10n.authLanguage,
      children: [
        for (final language in FbLanguage.values)
          FbChoiceRow(
            title: language.nativeName,
            selected: language == ref.watch(languageProvider),
            onTap: () {
              ref.read(languageProvider.notifier).choose(language);
              Navigator.of(context).pop();
            },
          ),
      ],
    ),
  ),
);
