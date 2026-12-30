import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/settings/data/my_data.dart';
import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Verilerin senin": what I agreed to and when, everything as a file, and the way out.
class PrivacyPage extends ConsumerWidget {
  const PrivacyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final openPage = ref.read(openLegalPageProvider);
    final consents = ref.watch(userProvider)?.consents ?? const {};
    final terms = consents[ConsentKind.terms];
    final health = consents[ConsentKind.health];
    return FbPage(
      title: l10n.settingsPrivacyTitle,
      subtitle: l10n.settingsPrivacyBody,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x6,
        children: [
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.lock,
                title: l10n.settingsPolicy,
                onTap: () => unawaited(openPage(LegalPage.privacy)),
              ),
              FbRow(
                icon: FbIcons.fileText,
                title: l10n.settingsTerms,
                subtitle: terms == null
                    ? null
                    : l10n.settingsAcceptedOn(date: format.fullDate(terms.at)),
                onTap: () => unawaited(openPage(LegalPage.terms)),
              ),
              if (FbBuild.health)
                FbRow(
                  icon: FbIcons.heartbeat,
                  title: l10n.settingsHealth,
                  subtitle: health == null
                      ? l10n.settingsHealthNotAllowed
                      : l10n.settingsAllowedOn(
                          date: format.fullDate(health.at),
                        ),
                  onTap: () => context.push(Links.healthConsent),
                ),
            ],
          ),
          FbGroup(
            children: [
              const _ExportRow(),
              FbRow(
                icon: FbIcons.trash,
                title: l10n.settingsDelete,
                onTap: () => context.push(SettingsPages.delete),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ExportRow extends ConsumerStatefulWidget {
  const _ExportRow();

  @override
  ConsumerState<_ExportRow> createState() => _ExportRowState();
}

class _ExportRowState extends ConsumerState<_ExportRow> {
  bool _isBusy = false;

  Future<void> _share() async {
    setState(() => _isBusy = true);
    try {
      await shareMyData(ref);
    } on ApiError catch (e) {
      if (mounted) showFbToast(context, e.text(context.l10n));
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) => FbRow(
    icon: FbIcons.downloadSimple,
    title: context.l10n.settingsExport,
    subtitle: context.l10n.settingsExportDetail,
    trailing: _isBusy ? const FbSpinner() : null,
    onTap: _isBusy ? null : _share,
  );
}
