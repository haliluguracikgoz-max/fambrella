import 'dart:async';

import 'package:fambrella/features/protection/data/own_protection.dart';
import 'package:fambrella/features/protection/ui/person_page.dart';
import 'package:fambrella/features/protection/ui/protection_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Whether a phone can really do its job: this one, and those of whom one looks after.
final protectionModule = FeatureModule(
  name: 'protection',
  routes: [
    GoRoute(path: '/protection', builder: (_, _) => const ProtectionScreen()),
    GoRoute(
      path: '/member/:id/protection',
      builder: (_, state) => PersonProtectionPage(state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.safety,
      order: 10,
      icon: FbIcons.shieldCheck,
      label: (l) => l.protectionTitle,
      path: '/protection',
      value: (context, ref) {
        if (_isStopped(ref)) return context.l10n.coreOff;
        final missing = ref.watch(ownSettingsProvider)?.missing.length ?? 0;
        return missing == 0 ? null : context.l10n.protectionMissing(n: missing);
      },
      warns: (ref) =>
          _isStopped(ref) || !(ref.watch(ownSettingsProvider)?.isReady ?? true),
    ),
  ],
  personSettings: [
    PersonSetting(
      group: PersonSettingGroup.safety,
      order: 10,
      isVisible: (family, member) =>
          !family.isMe(member) && family.canSee(member, Private.safety),
      builder: (context, _, member) => FbRow(
        icon: FbIcons.shieldCheck,
        title: context.l10n.protectionTitle,
        onTap: () => unawaited(context.push('/member/${member.id}/protection')),
      ),
    ),
  ],
);

bool _isStopped(WidgetRef ref) =>
    ref.watch(protectionPausedProvider).valueOrNull ?? false;
