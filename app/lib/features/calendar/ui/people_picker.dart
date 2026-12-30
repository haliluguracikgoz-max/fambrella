import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The family as faces: whoever takes part has a tick, the others are pale. A tap changes
/// it. Six reach from margin to margin, more run off the edge.
class PeoplePicker extends StatefulWidget {
  const PeoplePicker({
    required this.family,
    required this.members,
    required this.chosen,
    required this.onChanged,
    super.key,
  });

  final FamilyState family;
  final List<Member> members;
  final Set<String> chosen;

  /// Null when they are only to be looked at: then all of them take part.
  final ValueChanged<Set<String>>? onChanged;

  @override
  State<PeoplePicker> createState() => _PeoplePickerState();
}

class _PeoplePickerState extends State<PeoplePicker> {
  static const _face = 44.0;
  static const _fit = 6;

  /// Who stands in front when there are many. Nobody moves while one is choosing.
  late final Set<String> _first = widget.chosen;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final members = widget.members;
      final runsOff = members.length > _fit;
      // The gaps belong to the faces: what one touches is larger than what one sees.
      final step = runsOff
          ? _face + 12
          : math.min(
              72.0,
              (space.maxWidth - 2 * FbSpace.margin - _face) / (_fit - 1),
            );
      final row = Padding(
        padding: EdgeInsets.symmetric(
          horizontal: FbSpace.margin - (step - _face) / 2,
        ),
        child: Row(
          children: [
            for (final member
                in runsOff
                    ? [
                        ...members.where((one) => _first.contains(one.id)),
                        ...members.where((one) => !_first.contains(one.id)),
                      ]
                    : members)
              SizedBox(width: step, height: _face + 12, child: _person(member)),
          ],
        ),
      );
      return runsOff
          ? SingleChildScrollView(scrollDirection: Axis.horizontal, child: row)
          : row;
    },
  );

  Widget _person(Member member) {
    final PeoplePicker(:family, :chosen, :onChanged) = widget;
    final isChosen = chosen.contains(member.id);
    final name = family.isMe(member)
        ? context.l10n.coreNameYou(name: context.format.isolate(member.name))
        : member.name;
    final face = Center(
      child: AnimatedSwitcher(
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        child: FbAvatar(
          key: ValueKey(isChosen),
          name: member.name,
          colorIndex: member.colorIndex,
          photoUrl: member.photoUrl,
          state: onChanged == null
              ? FbPersonState.ok
              : isChosen
              ? FbPersonState.seen
              : FbPersonState.waiting,
        ),
      ),
    );
    if (onChanged == null) return Semantics(label: name, child: face);
    return Semantics(
      label: name,
      checked: isChosen,
      child: FbTap(
        shape: const CircleBorder(),
        onTap: () => onChanged(
          isChosen ? chosen.difference({member.id}) : {...chosen, member.id},
        ),
        child: face,
      ),
    );
  }
}
