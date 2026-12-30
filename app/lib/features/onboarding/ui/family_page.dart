import 'dart:async';

import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/join_page.dart';
import 'package:fambrella/features/onboarding/ui/new_family_page.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Merhaba Ayşe": start a family, or come into one. Also for somebody whose last family
/// is gone.
class FamilyPage extends ConsumerWidget {
  const FamilyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final user = ref.watch(userProvider);
    final name = (user?.displayName ?? '').trim();
    final firstName = name.split(RegExp(r'\s+')).first;
    final invite = ref.watch(keptInviteProvider);
    return StepBack(
      onBack: () => context.go(StartStep.name.path),
      child: FbUmbrellaPage.low(
        umbrella: FbUmbrella(
          places: [
            null,
            FbUmbrellaPlace(
              id: 'me',
              name: firstName,
              face: (size) => FbAvatar(
                name: name,
                colorIndex: 0,
                photoUrl: user?.photoUrl,
                size: size,
              ),
            ),
            null,
          ],
          lit: 1,
          edge: FbUmbrella.low(context),
          leastEdge: MediaQuery.paddingOf(context).top + 216,
          face: 96,
        ),
        // Without a family there is no menu, but there must be a way to sign out or to
        // delete the account.
        onCanopy: FbCanopyBar(
          end: FbIconButton(
            FbIcons.gearSix,
            label: l10n.settingsTitle,
            color: context.colors.onCanopy,
            onPressed: () => unawaited(context.push(Links.settings)),
          ),
        ),
        bottom: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: FbSpace.item,
          children: [
            FbButton(
              l10n.onboardingCreate,
              onPressed: () => context.go(NewFamilyPage.path),
            ),
            FbButton.outline(
              l10n.onboardingHaveInvite,
              onPressed: () => context.go(
                invite == null ? JoinPage.path : Links.invite(invite),
              ),
            ),
          ],
        ),
        children: [
          FbStepTitle(
            l10n.onboardingHello(name: firstName),
            subtitle: l10n.onboardingHelloBody,
            isLarge: true,
          ),
          const SizedBox(height: 28),
        ],
      ),
    );
  }
}
