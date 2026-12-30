import 'dart:async';

import 'package:fambrella/features/family/ui/family_screen.dart';
import 'package:fambrella/features/family/ui/handover_page.dart';
import 'package:fambrella/features/family/ui/invite_screen.dart';
import 'package:fambrella/features/family/ui/member_screen.dart';
import 'package:fambrella/features/family/ui/member_settings_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:url_launcher/url_launcher.dart';

/// Who belongs to the family, inviting, and the page of a person.
final familyModule = FeatureModule(
  name: 'family',
  routes: [
    GoRoute(path: '/family', builder: (_, _) => const FamilyScreen()),
    GoRoute(
      path: Links.inviteSomebody,
      builder: (_, _) => const InviteScreen(),
    ),
    GoRoute(
      path: Links.handover(':id'),
      builder: (_, state) => HandoverPage(state.pathParameters['id']!),
    ),
    GoRoute(
      path: Links.person(':id'),
      builder: (_, state) => MemberScreen(id: state.pathParameters['id']!),
    ),
    GoRoute(
      path: '/member/:id',
      builder: (_, state) => MemberScreen(id: state.pathParameters['id']!),
    ),
    GoRoute(
      path: '/member/:id/settings',
      builder: (_, state) =>
          MemberSettingsScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 10,
      icon: FbIcons.usersThree,
      label: (l) => l.familyTitle,
      path: '/family',
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 30,
      icon: FbIcons.phone,
      label: (l) => l.familyCall,
      isVisible: (family, member) =>
          !family.isMe(member) && (member.phone ?? '').isNotEmpty,
      onPressed: (_, _, member) =>
          unawaited(launchUrl(Uri(scheme: 'tel', path: member.phone))),
    ),
  ],
);
