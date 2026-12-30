import 'dart:async';

import 'package:fambrella/features/protection/data/own_protection.dart';
import 'package:fambrella/features/protection/data/their_protection.dart';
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
      builder: (context, ref, member) => FbRow(
        icon: FbIcons.shieldCheck,
        title: context.l10n.protectionTitle,
        value: _shortly(
          ref.watch(theirProtectionProvider(member.id)),
          member,
          context.l10n,
        ),
        onTap: () => unawaited(context.push('/member/${member.id}/protection')),
      ),
    ),
  ],
);

/// One or two words for the row on the page of a person. Nothing as long as we do not know
/// it for sure: "Tamam" must never be a guess.
String? _shortly(
  AsyncValue<Cached<TheirProtection>> value,
  Member member,
  L10n l10n,
) {
  final known = value.hasError ? null : value.valueOrNull;
  if (known == null || known.isOffline) return null;
  final theirs = known.value;
  if (theirs.isOffFor(member)) return l10n.coreOff;
  if (theirs.reportedAt == null || !theirs.isConnected) return null;
  final missing = theirs.settingsOf(member).missing.length;
  return missing == 0
      ? l10n.protectionInOrder
      : l10n.protectionMissing(n: missing);
}

bool _isStopped(WidgetRef ref) =>
    ref.watch(protectionPausedProvider).valueOrNull ?? false;
