import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/settings/data/app_version.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/data/support.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Which version this is, what we promise, and whose work is inside.
class AboutPage extends ConsumerWidget {
  const AboutPage({super.key});

  static final _mapCopyright = Uri.https('www.openstreetmap.org', '/copyright');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final version = ref.watch(appVersionProvider);
    final openPage = ref.read(openLegalPageProvider);
    return FbPage(
      title: 'Fambrella',
      subtitle: version == null
          ? null
          : l10n.settingsVersion(version: context.format.isolate(version)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x6,
        children: [
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.question,
                title: l10n.settingsHelp,
                onTap: () => context.push(SettingsPages.help),
              ),
              FbRow(
                icon: FbIcons.fileText,
                title: l10n.settingsTerms,
                onTap: () => unawaited(openPage(LegalPage.terms)),
              ),
              FbRow(
                icon: FbIcons.lock,
                title: l10n.settingsPolicy,
                onTap: () => unawaited(openPage(LegalPage.privacy)),
              ),
            ],
          ),
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.mapTrifold,
                title: l10n.settingsMapData,
                subtitle: l10n.settingsMapDataBy,
                onTap: () =>
                    unawaited(ref.read(openOutsideProvider)(_mapCopyright)),
              ),
              FbRow(
                icon: FbIcons.code,
                title: l10n.settingsLicences,
                onTap: () => context.push(SettingsPages.licences),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
