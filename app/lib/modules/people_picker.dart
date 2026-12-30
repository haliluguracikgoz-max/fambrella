import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// The family as faces, me last: whoever is chosen has a tick, the others are pale. A tap
/// changes it. Six reach from margin to margin. When there are more, the edge of the
/// screen goes through the middle of a face: one sees that it goes on.
class PeoplePicker extends StatefulWidget {
  const PeoplePicker({
    required this.family,
    required this.chosen,
    required ValueChanged<Set<String>> this.onChanged,
    this.oneAtMost = false,
    this.withMe = true,
    this.withAppOff = true,
    super.key,
  });

  /// Only the [chosen] ones. Touching a face says who that is.
  const PeoplePicker.shown({
    required this.family,
    required this.chosen,
    super.key,
  }) : onChanged = null,
       oneAtMost = false,
       withMe = true,
       withAppOff = true;

  final FamilyState family;
  final Set<String> chosen;
  final ValueChanged<Set<String>>? onChanged;

  /// Choosing somebody takes the place of the one before.
  final bool oneAtMost;

  /// False where only others can be meant: whom to tell about me.
  final bool withMe;

  /// False where whoever is chosen has to hear of it.
  final bool withAppOff;

  @override
  State<PeoplePicker> createState() => _PeoplePickerState();
}

class _PeoplePickerState extends State<PeoplePicker> {
  static const _face = 44.0;
  static const _fit = 6;

  /// Who stands in front when there are many. Nobody moves while one is choosing.
  late final Set<String> _first = widget.chosen;

  List<Member> get _members {
    bool isThere(Member member) => widget.onChanged == null
        ? widget.chosen.contains(member.id)
        : member.isActive &&
              (widget.withMe || !widget.family.isMe(member)) &&
              (widget.withAppOff || !member.hearsNothing);
    final members = [...widget.family.meLast.where(isThere)];
    if (members.length <= _fit) return members;
    bool isFirst(Member member) => _first.contains(member.id);
    return [
      ...members.where(isFirst),
      ...members.where((member) => !isFirst(member)),
    ];
  }

  static double _stepWhenCut(double width) {
    final rest = width - FbSpace.margin - _face / 2;
    return rest / math.max(1, rest ~/ (_face + 8));
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final members = _members;
      final runsOff = members.length > _fit;
      // The gaps belong to the faces: what one touches is larger than what one sees.
      final step = runsOff
          ? _stepWhenCut(space.maxWidth)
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
            for (final member in members)
              SizedBox(width: step, height: _face + 8, child: _person(member)),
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
    if (onChanged == null) {
      return Semantics(
        button: true,
        label: name,
        child: FbTap(
          shape: const CircleBorder(),
          onTap: () => unawaited(context.push(Links.person(member.id))),
          child: face,
        ),
      );
    }
    return Semantics(
      label: name,
      checked: isChosen,
      child: FbTap(
        shape: const CircleBorder(),
        onTap: () => onChanged(
          isChosen
              ? chosen.difference({member.id})
              : {if (!widget.oneAtMost) ...chosen, member.id},
        ),
        child: face,
      ),
    );
  }
}
