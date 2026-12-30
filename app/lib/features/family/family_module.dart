import 'dart:async';

import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/features/family/ui/contacts_page.dart';
import 'package:fambrella/features/family/ui/handover_page.dart';
import 'package:fambrella/features/family/ui/invite_page.dart';
import 'package:fambrella/features/family/ui/invite_who_page.dart';
import 'package:fambrella/features/family/ui/people_page.dart';
import 'package:fambrella/features/family/ui/person_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';
import 'package:url_launcher/url_launcher.dart';

/// Who belongs to the family, inviting, and the page of a person.
final familyModule = FeatureModule(
  name: 'family',
  routes: [
    GoRoute(path: Links.family, builder: (_, _) => const PeoplePage()),
    GoRoute(
      path: Links.inviteSomebody,
      builder: (_, _) => const InviteWhoPage(),
    ),
    GoRoute(
      path: invitePath(':id'),
      builder: (_, state) => InvitePage(
        state.pathParameters['id']!,
        fresh: switch (state.extra) {
          final Invite invite => invite,
          _ => null,
        },
        key: ValueKey(state.uri.path),
      ),
    ),
    GoRoute(
      path: Links.handover(':id'),
      builder: (_, state) => HandoverPage(
        state.pathParameters['id']!,
        isStaying: state.extra == true,
      ),
    ),
    // Until the map shows one person by themselves.
    GoRoute(
      path: Links.member(':id'),
      redirect: (_, state) => Links.person(state.pathParameters['id']!),
    ),
    GoRoute(
      path: Links.person(':id'),
      builder: (_, state) => PersonPage(state.pathParameters['id']!),
    ),
    GoRoute(
      path: contactsPath(':id'),
      builder: (_, state) => ContactsPage(state.pathParameters['id']!),
    ),
  ],
  personActions: [
    PersonAction.quick(
      order: 30,
      icon: FbIcons.phone,
      label: (l) => l.familyCall,
      isVisible: (family, member) =>
          !family.isMe(member) && (member.phone ?? '').isNotEmpty,
      onPressed: (_, _, member) => callNumber(member.phone!),
    ),
  ],
);

/// [id] is the member a place is kept for, or an invitation without a name.
String invitePath(String id) => '${Links.inviteSomebody}/$id';

String contactsPath(String memberId) => '${Links.person(memberId)}/contacts';

/// Opens the dialler with the number in it.
void callNumber(String phone) =>
    unawaited(quietly(() => launchUrl(Uri(scheme: 'tel', path: phone))));
