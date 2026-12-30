import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:fambrella/domain/family/person_words.dart';
import 'package:fambrella/domain/history/history_day.dart';
import 'package:fambrella/domain/places/places.dart';
import 'package:fambrella/domain/sharing/locations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

extension RoleText on Role {
  String text(L10n l10n) => switch (this) {
    Role.owner => l10n.coreRoleOwner,
    Role.admin => l10n.coreRoleAdmin,
    Role.adult => l10n.coreRoleAdult,
    Role.elder => l10n.coreRoleElder,
    Role.child => l10n.coreRoleChild,
    // Without health there is nobody to care for, only somebody who helps.
    Role.caregiver =>
      FbBuild.health ? l10n.coreRoleCaregiver : l10n.coreRoleHelper,
  };
}

/// Where people are, in words, with everything this phone knows:
/// `ref.watch(wordsProvider)(member, context.format)`. With the day of somebody it can
/// also say since when they are on the way.
final wordsProvider =
    Provider.autoDispose<
      PersonWords Function(Member member, FbFormat format, {HistoryDay? today})
    >((ref) {
      final locations =
          ref.watch(locationsProvider).valueOrNull?.value ?? const Locations();
      final places = ref.watch(placesProvider).valueOrNull?.value ?? const [];
      return (member, format, {today}) => PersonWords.of(
        member,
        format,
        locations: locations,
        places: places,
        today: today,
      );
    });

/// The avatar of a member with the state of the phone.
class MemberAvatar extends StatelessWidget {
  const MemberAvatar(
    this.member, {
    this.size = 44,
    this.showState = true,
    super.key,
  });

  final Member member;
  final double size;
  final bool showState;

  @override
  Widget build(BuildContext context) => FbAvatar(
    name: member.name,
    colorIndex: member.colorIndex,
    photoUrl: member.photoUrl,
    size: size,
    state: showState ? member.avatarState : FbPersonState.ok,
  );
}

/// The row that stands for a person in every list: the face, "Zeynep okulda", and below it
/// since when. The battery only when it is low, in words.
class MemberRow extends ConsumerWidget {
  const MemberRow(this.member, {required this.onTap, super.key});

  final Member member;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = ref.watch(wordsProvider);
    final state = ref.watch(
      locationsProvider.select(
        (read) =>
            (read.valueOrNull?.value ?? const Locations()).stateOf(member),
      ),
    );
    return PeopleRow(
      onTap: onTap,
      leading: FbAvatar(
        name: member.name,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        // The line below the name says it.
        state: state == FbPersonState.lowBattery ? FbPersonState.ok : state,
      ),
      child: FbLiveBuilder(
        builder: (context) {
          final now = words(member, context.format);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FbWholeWords(child: Text(now.title, style: context.type.body)),
              PersonLine.small(now),
            ],
          );
        },
      ),
    );
  }
}

/// The bare row of such a list, for what stands between the people, like "Herkese sor".
class PeopleRow extends StatelessWidget {
  const PeopleRow({
    required this.leading,
    required this.child,
    required this.onTap,
    super.key,
  });

  final Widget leading;
  final Widget child;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => FbTap(
    onTap: onTap,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 60),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: FbSpace.margin,
          vertical: 8,
        ),
        child: Row(
          spacing: FbSpace.item,
          children: [
            leading,
            Expanded(child: child),
          ],
        ),
      ),
    ),
  );
}
