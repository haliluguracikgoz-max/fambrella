import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/features/settings/data/app_version.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/ui/theme_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Myself first, then how this phone behaves, then my data and the app itself. Also for
/// somebody without a family, and with the few things that stay when Fambrella is off.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    if (ref.watch(isClosedProvider)) return const _WhatStays();
    final hasFamily = ref.watch(activeFamilyProvider) != null;
    final licence = ref.watch(licenceProvider);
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
              if (FbBuild.billing)
                FbRow(
                  icon: FbIcons.creditCard,
                  title:
                      ref.watch(paysOnceProvider) ||
                          licence?.kind == LicenceKind.year
                      ? l10n.licenceOnceTitle
                      : l10n.licenceTitle,
                  value: licence?.shortStateIn(l10n, context.format),
                  onTap: () => context.push(Links.licence),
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

/// Neither the free days nor the subscription last any longer. What everybody may always
/// do stays: read it in their language, take their data, get help and go.
class _WhatStays extends ConsumerStatefulWidget {
  const _WhatStays();

  @override
  ConsumerState<_WhatStays> createState() => _WhatStaysState();
}

class _WhatStaysState extends ConsumerState<_WhatStays> {
  bool _isLeaving = false;

  Future<void> _signOut() async {
    final session = ref.read(sessionProvider.notifier);
    final sure = await askToSignOut(context, ref);
    if (!sure || !mounted) return;
    setState(() => _isLeaving = true);
    await session.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final licence = ref.watch(licenceProvider);
    return FbPage(
      title: l10n.settingsTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x6,
        children: [
          const _Me(),
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.globe,
                title: l10n.settingsLanguage,
                value: ref.watch(languageProvider).nativeName,
                onTap: () => unawaited(chooseLanguage(context)),
              ),
              FbRow(
                icon: FbIcons.lock,
                title: l10n.settingsPrivacy,
                onTap: () => context.push(SettingsPages.privacy),
              ),
              FbRow(
                icon: FbIcons.question,
                title: l10n.settingsHelp,
                onTap: () => context.push(SettingsPages.help),
              ),
              // Google may still be trying to collect the money for it.
              if (licence?.store != null && licence?.kind != LicenceKind.year)
                FbRow(
                  icon: FbIcons.creditCard,
                  title: l10n.licenceManage,
                  subtitle: licence?.store == LicenceStore.play
                      ? l10n.licenceAtStore
                      : null,
                  onTap: () => unawaited(manageSubscription(context, ref)),
                ),
              if (ref.watch(activeFamilyProvider) != null)
                FbRow(
                  icon: FbIcons.usersThree,
                  title: l10n.licenceLeaveFamily,
                  onTap: () => context.push(Links.family),
                ),
              FbRow(
                icon: FbIcons.signOut,
                title: l10n.settingsSignOut,
                trailing: _isLeaving ? const FbSpinner() : null,
                onTap: _isLeaving ? null : _signOut,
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
      // Nothing about oneself can be changed while Fambrella is off.
      onTap: ref.watch(isClosedProvider)
          ? null
          : () => context.push(SettingsPages.me),
    );
  }
}
