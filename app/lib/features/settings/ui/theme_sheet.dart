import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Light, dark, or as the phone has it. Applies at once.
Future<void> chooseTheme(BuildContext context) => showFbSheet<void>(
  context,
  builder: (_) => Consumer(
    builder: (context, ref, _) {
      final now = ref.watch(themeModeProvider);
      return FbSheet(
        title: context.l10n.settingsTheme,
        children: [
          for (final mode in ThemeMode.values)
            FbChoiceRow(
              title: mode.words(context.l10n),
              selected: mode == now,
              onTap: () {
                ref.read(themeModeProvider.notifier).choose(mode);
                Navigator.of(context).pop();
              },
            ),
        ],
      );
    },
  ),
);

extension ThemeModeWords on ThemeMode {
  String words(L10n l10n) => switch (this) {
    ThemeMode.system => l10n.settingsThemeSystem,
    ThemeMode.light => l10n.settingsThemeLight,
    ThemeMode.dark => l10n.settingsThemeDark,
  };
}
