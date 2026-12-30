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

/// The row that stands for a person in every list: avatar, name, where, battery.
class MemberRow extends ConsumerWidget {
  const MemberRow(
    this.member, {
    this.onTap,
    this.subtitle,
    this.trailing,
    this.isMe = false,
    super.key,
  });

  final Member member;
  final VoidCallback? onTap;

  /// Instead of where the person is.
  final String? subtitle;

  /// Instead of the battery.
  final Widget? trailing;
  final bool isMe;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final battery = member.presence?.battery;
    final words = subtitle == null ? ref.watch(wordsProvider) : null;
    return FbLiveBuilder(
      builder: (context) => FbRow(
        leading: MemberAvatar(member),
        title: isMe
            ? l10n.coreNameYou(name: context.format.isolate(member.name))
            : member.name,
        subtitle: subtitle ?? words!(member, context.format).status(l10n),
        trailing:
            trailing ??
            (battery == null
                ? null
                : FbBattery(battery.percent, charging: battery.charging)),
        onTap: onTap,
      ),
    );
  }
}
