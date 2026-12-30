import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

extension RoleWords on Role {
  /// For texts that choose by role. Without health there is nobody to care for, only
  /// somebody who helps.
  String get key => this == Role.caregiver && !FbBuild.health ? 'helper' : wire;

  /// What it means for somebody who is invited.
  String means(L10n l10n) => l10n.familyRoleMeans(role: key);

  /// What somebody may do with it.
  String can(L10n l10n) => l10n.familyRoleCan(role: key);
}

extension Whose on FamilyState {
  /// For texts that say "you" to the person of this phone: `mine` or `theirs`.
  String whose(Member member) => isMe(member) ? 'mine' : 'theirs';
}

/// "Aile büyüğü · Büyükanne", each on its own line where both do not fit beside the face.
/// Null for an adult about whom nobody has written anything.
String? personLine(BuildContext context, Member member) {
  final l10n = context.l10n;
  final words = [
    if (!member.isActive)
      l10n.coreInvited
    else if (member.role != Role.adult)
      member.role.text(l10n),
    if (member.relation?.isNotEmpty ?? false) member.relation!,
  ];
  if (words.isEmpty) return null;
  final line = words.join(' · ');
  final room =
      MediaQuery.sizeOf(context).width -
      2 * FbSpace.margin -
      FbSpace.x4 -
      FbHead.faceSize;
  final fits = widthOf(context, line, context.type.body) <= room;
  return fits ? line : words.join('\n');
}

/// "Davet 31 saat daha geçerli"
String inviteState(L10n l10n, Invite? invite) => switch (_left(invite)) {
  (hours: 0, minutes: 0) => l10n.familyInviteOver,
  (hours: 0, :final minutes) => l10n.familyInviteMinutes(n: minutes),
  (:final hours, minutes: _) => l10n.familyInviteHours(n: hours),
};

/// "Davet 31 saat geçerli, bir kez kullanılır."
String inviteTerms(L10n l10n, Invite invite) => switch (_left(invite)) {
  (hours: 0, :final minutes) => l10n.familyInviteOnceMinutes(n: minutes),
  (:final hours, minutes: _) => l10n.familyInviteOnce(n: hours),
};

/// Rounded up, so that a fresh one has 48 hours and not 47.
({int hours, int minutes}) _left(Invite? invite) {
  final minutes = ((invite?.left ?? Duration.zero).inSeconds / 60).ceil();
  return minutes > 60
      ? (hours: (minutes / 60).ceil(), minutes: 0)
      : (hours: 0, minutes: minutes);
}

/// Somebody has a place here, but nobody sits there yet: a ring instead of a face.
class FreePlace extends StatelessWidget {
  const FreePlace(this.name, {this.size = 44, super.key});

  final String? name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final name = this.name;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: c.ring, width: 1.5),
        ),
        child: name == null
            ? Icon(FbIcons.userPlus, size: size * 0.45, color: c.inkSoft)
            : Text(
                FbAvatar.initial(name),
                textScaler: TextScaler.noScaling,
                style: context.type.heading
                    .tinted(c.inkSoft)
                    .copyWith(fontSize: size * 0.42, height: 1),
              ),
      ),
    );
  }
}
