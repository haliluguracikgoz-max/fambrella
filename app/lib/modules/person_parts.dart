import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/sharing/locations.dart';
import 'package:fambrella/modules/feature_module.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

List<PersonAction> _actions(
  WidgetRef ref,
  FamilyState family,
  Member member, {
  required bool quick,
}) => [
  for (final module in ref.watch(featureModulesProvider))
    for (final action in module.personActions)
      if (action.isQuick == quick && action.showsFor(family, member)) action,
]..sort((a, b) => a.order.compareTo(b.order));

/// The most important thing a feature has to say about [member], or null.
PersonHeadline? headlineOf(
  BuildContext context,
  WidgetRef ref,
  Member member,
) =>
    [
      for (final module in ref.watch(featureModulesProvider))
        ?module.personHeadline?.call(context, ref, member),
    ].fold(
      null,
      (first, other) =>
          first == null || other.rank > first.rank ? other : first,
    );

/// What a feature puts in the place of everything that is usually said about [member], or
/// null.
Widget? personCardOf(BuildContext context, WidgetRef ref, Member member) => [
  for (final module in ref.watch(featureModulesProvider))
    ?module.personCard?.call(context, ref, member),
].firstOrNull;

/// What one can do for [member] at this moment, for the round buttons.
List<PersonAction> quickActionsOf(
  WidgetRef ref,
  FamilyState family,
  Member member,
) {
  final location = ref.watch(locationsProvider).valueOrNull?.value[member.id];
  final hasPosition = location != null && !location.approximate;
  final isProtected = member.presence?.state != PresenceState.paused;
  return [
    for (final action in _actions(ref, family, member, quick: true))
      if ((hasPosition || !action.needsPosition) &&
          (isProtected || !action.needsProtection))
        action,
  ];
}

/// The round buttons of a person, five at most: Nasılsın?, Mesaj, Ara, Yol tarifi,
/// Siren.
class PersonQuickActions extends ConsumerWidget {
  const PersonQuickActions({
    required this.family,
    required this.member,
    super.key,
  });

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final actions = quickActionsOf(ref, family, member).take(5);
    if (actions.isEmpty) return const SizedBox.shrink();
    return FbRoundActions(
      actions: [
        for (final action in actions)
          FbRoundAction(
            icon: action.icon,
            label: action.label(context.l10n),
            onPressed: () => action.onPressed(context, ref, member),
          ),
      ],
    );
  }
}

/// Everything else about a person, as a group of rows.
class PersonActionRows extends ConsumerWidget {
  const PersonActionRows({
    required this.family,
    required this.member,
    super.key,
  });

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final actions = _actions(ref, family, member, quick: false);
    if (actions.isEmpty) return const SizedBox.shrink();
    return FbGroup(
      children: [
        for (final action in actions)
          FbRow(
            icon: action.icon,
            title: action.label(context.l10n),
            value: action.value?.call(context, ref, member),
            onTap: () => action.onPressed(context, ref, member),
          ),
      ],
    );
  }
}

/// The settings of a person, collected from all features.
class PersonSettingRows extends ConsumerWidget {
  const PersonSettingRows({
    required this.family,
    required this.member,
    super.key,
  });

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = [
      for (final module in ref.watch(featureModulesProvider))
        for (final setting in module.personSettings)
          if (setting.isVisible(family, member)) setting,
    ]..sort((a, b) => a.order.compareTo(b.order));
    final groups = [
      for (final group in PersonSettingGroup.values)
        [
          for (final setting in settings)
            if (setting.group == group) setting,
        ],
    ].where((rows) => rows.isNotEmpty).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, rows) in groups.indexed) ...[
          if (i > 0) const SizedBox(height: FbSpace.group),
          FbGroup(
            children: [
              for (final setting in rows) setting.builder(context, ref, member),
            ],
          ),
        ],
      ],
    );
  }
}
