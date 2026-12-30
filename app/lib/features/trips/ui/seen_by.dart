import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Everybody else in the family as large faces from margin to margin: whoever may see me
/// has a tick, the others are pale. When there are more than fit, the row runs off the
/// edge.
class SeenByPicker extends StatelessWidget {
  const SeenByPicker({
    required this.people,
    required this.first,
    required this.chosen,
    required this.onChanged,
    super.key,
  });

  final List<Member> people;

  /// Whoever stands in front: who was chosen when the page opened. Nobody moves while
  /// one is choosing.
  final Set<String> first;
  final Set<String> chosen;
  final ValueChanged<Set<String>> onChanged;

  static const _face = 52.0;
  static const _gap = 12.0;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final width = space.maxWidth - 2 * FbSpace.margin;
      final needed = people.length * (_face + _gap) - _gap;
      // Two or three faces do not stand at the two ends of the screen.
      final gap = needed > width || people.length < 5
          ? _gap
          : (width - people.length * _face) / (people.length - 1);
      final row = Padding(
        padding: FbSpace.page,
        child: Row(
          spacing: gap,
          children: [
            for (final person in people)
              if (first.contains(person.id)) _person(context, person),
            for (final person in people)
              if (!first.contains(person.id)) _person(context, person),
          ],
        ),
      );
      return needed > width
          ? SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              // The ticks reach a little beyond the faces.
              clipBehavior: Clip.none,
              child: row,
            )
          : row;
    },
  );

  Widget _person(BuildContext context, Member person) {
    final isChosen = chosen.contains(person.id);
    return Semantics(
      key: ValueKey(person.id),
      label: person.name,
      checked: isChosen,
      child: FbTap(
        shape: const CircleBorder(),
        onTap: () => onChanged(
          isChosen ? chosen.difference({person.id}) : {...chosen, person.id},
        ),
        child: AnimatedSwitcher(
          duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
          child: FbAvatar(
            key: ValueKey(isChosen),
            name: person.name,
            colorIndex: person.colorIndex,
            photoUrl: person.photoUrl,
            size: _face,
            state: isChosen ? FbPersonState.seen : FbPersonState.waiting,
          ),
        ),
      ),
    );
  }
}
