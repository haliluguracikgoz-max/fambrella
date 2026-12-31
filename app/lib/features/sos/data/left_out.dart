import 'package:fambrella/features/sos/data/silent_choice.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Somebody who was left out of a silent SOS, and who sees this person again when it is
/// over.
@immutable
class LeftOut {
  const LeftOut(
    this.member, {
    required this.familyId,
    this.tellsAdmins = false,
  });

  final Member member;
  final String familyId;

  /// Every admin hears of it when a child turns one of them off.
  final bool tellsAdmins;
}

/// In all families of this person. Asked anew each time and never kept on the phone, like
/// the choice itself, and nobody as long as this phone does not show that one.
final leftOutProvider = FutureProvider.autoDispose<List<LeftOut>>((ref) async {
  if (ref.watch(silentChoiceOpensProvider) != null) return const [];
  final api = ref.watch(apiProvider);
  Future<List<LeftOut>> ask(String familyId, String myId) async {
    final path = '/families/$familyId';
    final [family, choice, shares] = await Future.wait([
      api.get(path),
      api.get('$path/members/$myId/silent-sos'),
      api.get('$path/shares'),
    ]);
    return leftOutOf(
      FamilyState.fromJson(family! as Json),
      readList(shares, MemberShare.fromJson),
      isTold: SilentChoice.fromJson(choice! as Json).reaches,
    );
  }

  final families = [
    for (final MapEntry(:key, :value)
        in ref.watch(myMembershipsProvider).entries)
      ask(key, value),
  ];
  final all = await Future.wait(families).timeout(const Duration(seconds: 4));
  return [for (final some in all) ...some];
});

/// The people of [family] who have not been told, and who would see where this person is.
List<LeftOut> leftOutOf(
  FamilyState family,
  List<MemberShare> shares, {
  required bool Function(String memberId) isTold,
}) {
  final seeing = {
    for (final share in shares)
      if (share.isMutual) share.memberId,
  };
  return [
    for (final member in family.others)
      if (!isTold(member.id) && seeing.contains(member.id))
        LeftOut(
          member,
          familyId: family.id,
          tellsAdmins:
              family.me.role == Role.child && member.role.managesFamily,
        ),
  ];
}
