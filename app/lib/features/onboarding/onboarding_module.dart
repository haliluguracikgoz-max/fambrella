import 'dart:async';

import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/family_page.dart';
import 'package:fambrella/features/onboarding/ui/invitation_page.dart';
import 'package:fambrella/features/onboarding/ui/join_page.dart';
import 'package:fambrella/features/onboarding/ui/location_page.dart';
import 'package:fambrella/features/onboarding/ui/name_page.dart';
import 'package:fambrella/features/onboarding/ui/new_family_page.dart';
import 'package:fambrella/features/onboarding/ui/permission_page.dart';
import 'package:fambrella/features/onboarding/ui/protected_page.dart';
import 'package:fambrella/features/onboarding/ui/sharing_page.dart';
import 'package:fambrella/features/onboarding/ui/sound_page.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';

/// From signing in to the family map: a name, a family, who sees me, and what the phone
/// has to allow. `/start` always leads to what is still open.
final onboardingModule = FeatureModule(
  name: 'onboarding',
  // Whoever is inside already and joins one more family may leave before answering.
  homeBanners: (ref) => [
    if (ref.watch(openSharingProvider).valueOrNull ?? false)
      HomeBanner(
        id: 'onboarding.sharing',
        priority: HomeBannerPriority.protection,
        builder: (context) => FbBanner(
          tone: FbTone.info,
          icon: FbIcons.eyeSlash,
          title: context.l10n.onboardingShareOpen,
          message: context.l10n.onboardingShareOpenBody,
          floating: true,
          onTap: () => unawaited(context.push(Links.startSharing)),
        ),
      ),
  ],
  routes: [
    GoRoute(
      path: Links.start,
      redirect: (context, _) async {
        final container = ProviderScope.containerOf(context);
        var guards = const <Guard, GuardState>{};
        var isSharingOpen = false;
        // Without internet the question comes later, on the map.
        final sharing = container.listen(openSharingProvider.future, (_, _) {});
        await Future.wait([
          quietly(
            () async =>
                guards = await container.read(protectionProvider.future),
          ),
          quietly(
            () async => isSharingOpen = await sharing.read().timeout(
              const Duration(seconds: 3),
            ),
          ),
        ]);
        sharing.close();
        return nextStep(container.read, guards, isSharingOpen: isSharingOpen);
      },
    ),
    GoRoute(
      path: StartStep.name.path,
      pageBuilder: (_, state) =>
          fbStepPage(state, const NamePage(), hasUmbrella: true),
    ),
    GoRoute(
      path: StartStep.family.path,
      pageBuilder: (_, state) =>
          fbStepPage(state, const FamilyPage(), hasUmbrella: true),
    ),
    GoRoute(
      path: Links.newFamily,
      pageBuilder: (_, state) =>
          fbStepPage(state, const NewFamilyPage(), hasUmbrella: true),
    ),
    GoRoute(
      path: Links.joinFamily,
      pageBuilder: (_, state) => fbStepPage(state, const JoinPage()),
    ),
    GoRoute(
      path: Links.invite(':code'),
      pageBuilder: (_, state) => fbStepPage(
        state,
        InvitationPage(code: state.pathParameters['code']!),
        hasUmbrella: true,
      ),
    ),
    GoRoute(
      path: StartStep.sharing.path,
      pageBuilder: (_, state) => fbStepPage(state, const SharingPage()),
    ),
    GoRoute(
      path: StartStep.location.path,
      pageBuilder: (_, state) => fbStepPage(
        state,
        LocationPage(
          onDone: (context, {required isAllowed}) {
            ProviderScope.containerOf(
              context,
            ).read(answeredProvider.notifier).add(StartStep.location);
            goOn(context);
          },
        ),
      ),
    ),
    GoRoute(
      path: Links.locationDisclosure,
      pageBuilder: (_, state) =>
          fbStepPage<bool>(state, const LocationDisclosurePage()),
    ),
    GoRoute(
      path: StartStep.notifications.path,
      pageBuilder: (_, state) => fbStepPage(
        state,
        PermissionPage(
          step: StartStep.notifications,
          guard: Guard.notifications,
          picture: 'permission-notification',
          title: (l) => l.onboardingNotifyTitle,
          words: (l) => l.onboardingNotifyBody,
          yes: (l) => l.onboardingNotifyYes,
        ),
      ),
    ),
    GoRoute(
      path: StartStep.battery.path,
      pageBuilder: (_, state) => fbStepPage(
        state,
        PermissionPage(
          step: StartStep.battery,
          guard: Guard.battery,
          picture: 'permission-battery',
          title: (l) => l.onboardingBatteryTitle,
          words: (l) => l.onboardingBatteryBody,
          yes: (l) => l.onboardingBatteryYes,
        ),
      ),
    ),
    GoRoute(
      path: Links.smsDisclosure,
      pageBuilder: (_, state) => fbStepPage<bool>(
        state,
        PermissionPage(
          guard: Guard.sms,
          picture: 'no-signal',
          title: (l) => l.onboardingSmsTitle,
          words: (l) => l.onboardingSmsBody,
          yes: (l) => l.onboardingSmsYes,
        ),
      ),
    ),
    GoRoute(
      path: StartStep.sound.path,
      pageBuilder: (_, state) => fbStepPage(state, const SoundPage()),
    ),
    GoRoute(
      path: StartStep.protected.path,
      pageBuilder: (_, state) =>
          fbStepPage(state, const ProtectedPage(), hasUmbrella: true),
    ),
  ],
);
