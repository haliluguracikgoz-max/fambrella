import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/features/auth/ui/language_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final mode = ref.watch(themeModeProvider);
    return FbPage(
      title: l10n.settingsTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.group,
        children: [
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.translate,
                title: l10n.settingsLanguage,
                value: ref.watch(languageProvider).nativeName,
                onTap: () => showLanguageSheet(context),
              ),
            ],
          ),
          FbGroup(
            title: l10n.settingsTheme,
            children: [
              for (final (option, name) in [
                (ThemeMode.system, l10n.settingsThemeSystem),
                (ThemeMode.light, l10n.settingsThemeLight),
                (ThemeMode.dark, l10n.settingsThemeDark),
              ])
                FbChoiceRow(
                  title: name,
                  selected: mode == option,
                  onTap: () =>
                      ref.read(themeModeProvider.notifier).choose(option),
                ),
            ],
          ),
          FbGroup(
            title: l10n.settingsAccount,
            footer: ref.watch(userProvider)?.email,
            children: [
              FbRow(
                icon: FbIcons.signOut,
                title: l10n.coreSignOut,
                chevron: false,
                onTap: () => _signOut(context, ref),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _signOut(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final session = ref.read(sessionProvider.notifier);
    final sure = await confirmFb(
      context,
      title: l10n.settingsSignOutTitle,
      message: l10n.settingsSignOutBody,
      action: l10n.coreSignOut,
    );
    if (sure) await session.signOut();
  }
}
