import 'dart:async';

import 'package:fambrella/features/safety/ui/mine_page.dart';
import 'package:fambrella/features/safety/ui/person_page.dart';
import 'package:fambrella/modules/modules.dart';

/// What happens by itself when something may be wrong with somebody: no movement, a
/// flat battery, a phone out of reach, a crash. And who hears of it first.
final safetyModule = FeatureModule(
  name: 'safety',
  routes: [
    GoRoute(path: '/safety', builder: (_, _) => const MySafetyPage()),
    GoRoute(
      path: '/member/:id/safety',
      builder: (_, state) => PersonSafetyPage(state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 20,
      icon: FbIcons.lifebuoy,
      label: (l) => l.safetyTitle,
      path: '/safety',
    ),
  ],
  personSettings: [
    PersonSetting(
      group: PersonSettingGroup.safety,
      order: 20,
      isVisible: (family, member) =>
          !family.isMe(member) && family.canEdit(member, Editable.safety),
      builder: (context, _, member) => FbRow(
        icon: FbIcons.lifebuoy,
        title: context.l10n.safetyTitle,
        onTap: () => unawaited(context.push('/member/${member.id}/safety')),
      ),
    ),
  ],
);
