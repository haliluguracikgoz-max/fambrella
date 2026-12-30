import 'dart:async';

import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/features/health/health_links.dart';
import 'package:fambrella/features/health/ui/consent_screen.dart';
import 'package:fambrella/features/health/ui/health_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// The health card, and the question whether we may store anything about somebody's
/// health. A build without health data keeps the name and whom to call.
final healthModule = FeatureModule(
  name: 'health',
  routes: [
    GoRoute(path: Links.health, builder: (_, _) => const HealthScreen()),
    if (FbBuild.health) ...[
      GoRoute(
        path: HealthLinks.of(':memberId'),
        builder: (_, state) =>
            HealthScreen.of(state.pathParameters['memberId']!),
      ),
      GoRoute(
        path: Links.healthConsent,
        builder: (_, _) => const ConsentScreen(),
      ),
    ],
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 50,
      icon: FbIcons.identificationCard,
      label: (l) => FbBuild.health ? l.healthTitle : l.healthEmergencyCard,
      path: Links.health,
    ),
  ],
  personActions: [
    if (FbBuild.health)
      PersonAction.row(
        order: 50,
        icon: FbIcons.identificationCard,
        label: (l) => l.healthTitle,
        onPressed: (context, ref, member) =>
            unawaited(context.push(HealthLinks.of(member.id))),
        isVisible: (family, member) =>
            member.isActive &&
            !family.isMe(member) &&
            family.canSee(member, Private.health),
      ),
  ],
  // The copy of a card that was shared does not lie on the phone for ever.
  onStart: (ref) => ref.read(fileSharingProvider).clear(),
);
