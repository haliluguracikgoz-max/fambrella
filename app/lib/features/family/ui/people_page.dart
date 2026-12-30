import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/features/family/family_module.dart';
import 'package:fambrella/features/family/ui/family_menu.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Everybody in the family, and the places that are kept for those on their way.
class PeoplePage extends ConsumerWidget {
  const PeoplePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    // Whoever's app is closed may leave, hand over and delete. Everything else waits.
    final isClosed = ref.watch(isClosedProvider);
    final canInvite = !isClosed && (family?.canManage ?? false);
    final invites = canInvite
        ? ref.watch(invitesProvider).valueOrNull?.value
        : null;
    final nameless = [
      for (final invite in invites ?? const <Invite>[])
        if (invite.memberId == null && invite.isOpen) invite,
    ];
    return FbPage(
      title: family?.name,
      subtitle: family == null
          ? null
          : _count(l10n, family, nameless: nameless.length),
      onRefresh: () => Future.wait([
        ref.read(familyProvider.notifier).refresh(),
        if (canInvite) ref.read(invitesProvider.notifier).refresh(),
      ]),
      actions: [
        if (family != null)
          FbIconButton(
            FbIcons.dotsThree,
            label: l10n.coreMore,
            onPressed: () => unawaited(showFamilyMenu(context, ref, family)),
          ),
      ],
      bottom: canInvite
          ? FbButton(
              l10n.familyInvite,
              onPressed: () => unawaited(context.push(Links.inviteSomebody)),
            )
          : null,
      body: FbData(
        value: ref.watch(familyProvider),
        onRetry: ref.read(familyProvider.notifier).refresh,
        builder: (context, family) => FbLiveBuilder(
          builder: (context) => FbGroup.people(
            children: [
              for (final member in [
                family.me,
                ...family.members.where((member) => !family.isMe(member)),
              ])
                if (member.isActive)
                  FbRow(
                    leading: MemberAvatar(member, showState: member.isAppOff),
                    title: member.name,
                    subtitle: family.isMe(member)
                        ? l10n.familyYou(role: member.role.key)
                        : member.isAppOff
                        ? PersonWords.of(member, context.format).status(l10n)
                        : member.role == Role.adult
                        ? null
                        : member.role.text(l10n),
                    onTap: isClosed
                        ? null
                        : () =>
                              unawaited(context.push(Links.person(member.id))),
                  )
                else
                  FbRow(
                    leading: FreePlace(member.name),
                    title: member.name,
                    // Not known for whoever may not invite.
                    subtitle: invites == null
                        ? l10n.coreInvited
                        : inviteState(
                            l10n,
                            invites.firstWhereOrNull(
                              (invite) => invite.memberId == member.id,
                            ),
                          ),
                    onTap: canInvite
                        ? () => unawaited(context.push(invitePath(member.id)))
                        : null,
                  ),
              for (final invite in nameless)
                FbRow(
                  leading: const FreePlace(null),
                  title: l10n.familyNameless,
                  subtitle: inviteState(l10n, invite),
                  onTap: () => unawaited(context.push(invitePath(invite.id))),
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// "6 kişi, 1 davet bekliyor"
  static String _count(L10n l10n, FamilyState family, {required int nameless}) {
    final people = family.active.length;
    final waiting = family.members.length - people + nameless;
    return waiting == 0
        ? l10n.familyCount(n: people)
        : l10n.familyCountWaiting(
            people: l10n.familyCount(n: people),
            n: waiting,
          );
  }
}
