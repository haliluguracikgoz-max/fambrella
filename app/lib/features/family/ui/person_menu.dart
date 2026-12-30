import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/ui/actions_sheet.dart';
import 'package:fambrella/features/family/ui/ending.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What is behind the dots of a person: another number, what they may do here, reporting
/// and blocking from the messages, and taking them out of the family.
List<RareAction> rareActions(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Member member,
) {
  final l10n = context.l10n;
  final isMe = family.isMe(member);
  final isOwner = member.role == Role.owner;
  return [
    if (!isMe &&
        (member.phone ?? '').isNotEmpty &&
        family.canEdit(member, Editable.phone))
      (
        icon: FbIcons.phone,
        title: l10n.familyPhoneChange,
        isRed: false,
        act: () => showPhoneSheet(context, member: member),
      ),
    if (member.isActive && family.rolesFor(member).isNotEmpty)
      (
        icon: FbIcons.userGear,
        title: l10n.familyRole(whose: family.whose(member)),
        isRed: false,
        act: () => _chooseRole(context, ref, family, member),
      ),
    for (final action in rarePersonActions(ref, family, member))
      (
        icon: action.icon,
        title: action.label(l10n),
        isRed: false,
        act: () async => action.onPressed(context, ref, member),
      ),
    // Whoever has not joined yet is taken back with the invitation.
    if (family.canManage && !isMe && member.isActive && !isOwner)
      (
        icon: FbIcons.userMinus,
        title: l10n.familyRemove,
        isRed: true,
        act: () async {
          if (await removeMember(context, ref, member) && context.mounted) {
            fbGoBack(context);
          }
        },
      ),
  ];
}

Future<void> _chooseRole(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Member member,
) async {
  final l10n = context.l10n;
  final open = family.rolesFor(member);
  final chosen = await showFbSheet<Role>(
    context,
    builder: (context) => FbSheet(
      title: l10n.familyRoleTitle(
        whose: family.whose(member),
        name: context.format.isolate(member.name),
      ),
      children: [
        for (final role in const [
          Role.admin,
          Role.adult,
          Role.elder,
          Role.child,
          Role.caregiver,
        ])
          if (role == member.role || open.contains(role))
            FbChoiceRow(
              title: role.text(l10n),
              subtitle: role.can(l10n),
              selected: role == member.role,
              onTap: () => Navigator.of(context).pop(role),
            ),
      ],
    ),
  );
  if (chosen == null || chosen == member.role || !context.mounted) return;
  if (family.isMe(member) && !_canGoBackAlone(member.role, chosen)) {
    final isSure = await confirmFb(
      context,
      title: l10n.familyRoleSure(role: chosen.key),
      message: l10n.familyRoleNoWayBack,
      action: l10n.familyRoleYes,
    );
    if (!isSure || !context.mounted) return;
  }
  final calls = ref.read(familyCallsProvider);
  await sendOrSay(context, () => calls.change(member, {'role': chosen.wire}));
}

/// Everything else about oneself only an admin can turn back.
bool _canGoBackAlone(Role from, Role to) =>
    const {Role.adult, Role.elder}.containsAll({from, to});
