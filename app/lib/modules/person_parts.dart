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
  return [
    for (final action in _actions(ref, family, member, quick: true))
      if ((hasPosition || !action.needsPosition) &&
          action.needs.isMetBy(member.presence))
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

/// What is rarely needed and stands behind three dots.
List<PersonAction> rarePersonActions(
  WidgetRef ref,
  FamilyState family,
  Member member,
) => [
  for (final action in _actions(ref, family, member, quick: false))
    if (action.isRare) action,
];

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
  Widget build(BuildContext context, WidgetRef ref) =>
      FbGroup(children: _actionRows(context, ref, family, member));
}

List<Widget> _actionRows(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Member member,
) => [
  for (final action in _actions(ref, family, member, quick: false))
    if (!action.isRare)
      FbRow(
        icon: action.icon,
        title: action.label(context.l10n),
        value: action.value?.call(context, ref, member),
        onTap: () => action.onPressed(context, ref, member),
      ),
];

/// What all features know and set about a person, for their page: first what protects
/// them with the rows of [PersonActionRows], then what they share and how their app
/// looks. A group that nobody fills is missing.
class PersonRows extends ConsumerWidget {
  const PersonRows({required this.family, required this.member, super.key});

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = [
      for (final module in ref.watch(featureModulesProvider))
        for (final setting in module.personSettings)
          if (setting.isVisible(family, member)) setting,
    ]..sort((a, b) => a.order.compareTo(b.order));
    List<Widget> rowsOf(PersonSettingGroup group) => [
      for (final setting in settings)
        if (setting.group == group) setting.builder(context, ref, member),
    ];
    final groups = [
      [
        ...rowsOf(PersonSettingGroup.safety),
        ..._actionRows(context, ref, family, member),
        ...rowsOf(PersonSettingGroup.health),
      ],
      [
        ...rowsOf(PersonSettingGroup.profile),
        ...rowsOf(PersonSettingGroup.sharing),
        ...rowsOf(PersonSettingGroup.role),
      ],
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final rows in groups)
          if (rows.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: FbSpace.x6),
              child: FbGroup(children: rows),
            ),
      ],
    );
  }
}
