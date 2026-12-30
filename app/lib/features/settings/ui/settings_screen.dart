import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/features/settings/data/app_version.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/features/settings/ui/theme_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Myself first, then how this phone behaves, then my data and the app itself. Also for
/// somebody without a family.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final hasFamily = ref.watch(activeFamilyProvider) != null;
    final devices = ref.watch(devicesProvider);
    final known = devices.hasError ? null : devices.valueOrNull?.value;
    return FbPage(
      title: l10n.settingsTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x6,
        children: [
          const _Me(),
          FbGroup(
            children: [
              if (hasFamily)
                FbRow(
                  icon: FbIcons.bell,
                  title: l10n.settingsNotify,
                  onTap: () => context.push(SettingsPages.notifications),
                ),
              FbRow(
                icon: FbIcons.globe,
                title: l10n.settingsLanguage,
                value: ref.watch(languageProvider).nativeName,
                onTap: () => unawaited(chooseLanguage(context)),
              ),
              FbRow(
                icon: FbIcons.moon,
                title: l10n.settingsTheme,
                value: ref.watch(themeModeProvider).words(l10n),
                onTap: () => unawaited(chooseTheme(context)),
              ),
              FbRow(
                icon: FbIcons.deviceMobile,
                title: l10n.settingsDevices,
                value: known == null ? null : '${known.length}',
                onTap: () => context.push(Links.devices),
              ),
            ],
          ),
          FbGroup(
            children: [
              // Everybody else finds it in the menu.
              if (!hasFamily)
                FbRow(
                  icon: FbIcons.question,
                  title: l10n.settingsHelp,
                  onTap: () => context.push(SettingsPages.help),
                ),
              FbRow(
                icon: FbIcons.lock,
                title: l10n.settingsPrivacy,
                onTap: () => context.push(SettingsPages.privacy),
              ),
              FbRow(
                icon: FbIcons.info,
                title: l10n.settingsAbout,
                value: ref.watch(appVersionProvider),
                onTap: () => context.push(SettingsPages.about),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Me extends ConsumerWidget {
  const _Me();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(userProvider);
    if (user == null) return const SizedBox.shrink();
    final address = context.format.address(user.email);
    return FbRow(
      leading: FbAvatar(
        name: user.displayName ?? user.email,
        colorIndex: ref.watch(meProvider)?.colorIndex ?? 0,
        photoUrl: user.photoUrl,
      ),
      title: user.displayName ?? address,
      subtitle: user.displayName == null ? null : address,
      onTap: () => context.push(SettingsPages.me),
    );
  }
}
