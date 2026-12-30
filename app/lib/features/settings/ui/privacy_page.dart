import 'dart:async';

import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Verilerin senin": what I agreed to and when.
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
      body: FbGroup(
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
                  : l10n.settingsAllowedOn(date: format.fullDate(health.at)),
              onTap: () => context.push(Links.healthConsent),
            ),
        ],
      ),
    );
  }
}
