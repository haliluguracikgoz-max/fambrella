import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// Asks once more and says what it means for the others. True when the family is gone.
Future<bool> deleteFamily(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
) {
  final l10n = context.l10n;
  final calls = ref.read(familyCallsProvider);
  return _end(
    context,
    title: l10n.familyDeleteTitle(family: context.format.isolate(family.name)),
    message: _withTimer(
      l10n,
      family.others.isEmpty
          ? l10n.familyDeleteAloneBody
          : l10n.familyDeleteBody,
      runsTimer: ref.read(myTimersProvider).contains(family.myId),
    ),
    action: l10n.familyDelete,
    call: () => calls.delete(family.id),
  );
}

/// Leads to what is left: another family, or the question which one it shall be.
Future<void> leaveFamily(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
) async {
  final l10n = context.l10n;
  final hasLeft = await _end(
    context,
    title: l10n.familyLeaveTitle,
    message: _withTimer(
      l10n,
      l10n.familyLeaveBody,
      runsTimer: ref.read(myTimersProvider).contains(family.myId),
    ),
    action: l10n.familyLeave,
    call: ref.read(familyCallsProvider).leave,
  );
  if (hasLeft && context.mounted) {
    whenInFront(context, () => context.go(Links.home));
  }
}

/// Takes somebody out of the family, or takes back the place that was kept for them.
/// True when they are gone.
Future<bool> removeMember(BuildContext context, WidgetRef ref, Member member) {
  final l10n = context.l10n;
  final calls = ref.read(familyCallsProvider);
  return _end(
    context,
    title: member.isActive
        ? l10n.familyRemoveTitle(name: context.format.isolate(member.name))
        : l10n.familyWithdrawTitle,
    message: member.isActive
        ? l10n.familyRemoveBody
        : l10n.familyWithdrawPlaceBody,
    action: member.isActive ? l10n.familyRemove : l10n.familyWithdraw,
    call: () => calls.remove(member),
  );
}

/// An invitation without a name keeps no place. True when it opens nothing any more.
Future<bool> withdrawInvite(
  BuildContext context,
  WidgetRef ref,
  Invite invite,
) {
  final l10n = context.l10n;
  final calls = ref.read(familyCallsProvider);
  return _end(
    context,
    title: l10n.familyWithdrawTitle,
    message: l10n.familyWithdrawBody,
    action: l10n.familyWithdraw,
    call: () => calls.withdraw(invite),
  );
}

/// A safety timer of theirs ends as well. Nobody finds that out only afterwards.
String _withTimer(L10n l10n, String message, {required bool runsTimer}) =>
    runsTimer ? '$message\n\n${l10n.timersEndsToo}' : message;

Future<bool> _end(
  BuildContext context, {
  required String title,
  required String message,
  required String action,
  required Future<void> Function() call,
}) async {
  final isSure = await confirmFb(
    context,
    title: title,
    message: message,
    action: action,
    destructive: true,
  );
  return isSure && context.mounted && await sendOrSay(context, call);
}
