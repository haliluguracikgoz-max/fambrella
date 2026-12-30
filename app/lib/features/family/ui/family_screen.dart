import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Everybody in the family.
class FamilyScreen extends ConsumerWidget {
  const FamilyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbPage(
      title: l10n.familyTitle,
      onRefresh: ref.read(familyProvider.notifier).refresh,
      body: FbData(
        value: ref.watch(familyProvider),
        onRetry: ref.read(familyProvider.notifier).refresh,
        builder: (context, family) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbGroup.people(
              children: [
                for (final member in family.members)
                  MemberRow(
                    member,
                    isMe: family.isMe(member),
                    subtitle: member.isActive
                        ? member.role.text(l10n)
                        : l10n.coreInvited,
                    trailing: const SizedBox.shrink(),
                    onTap: () => context.push(Links.person(member.id)),
                  ),
              ],
            ),
            if (family.canManage) ...[
              const SizedBox(height: FbSpace.x6),
              FbGroup(
                children: [
                  FbRow(
                    icon: FbIcons.userPlus,
                    title: l10n.familyInviteRow,
                    onTap: () => context.push(Links.inviteSomebody),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
