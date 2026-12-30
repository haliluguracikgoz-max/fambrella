import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:flutter/material.dart';

/// What somebody knows about an emergency.
enum FbShelterState {
  /// Nothing to say yet.
  none,

  /// Their phone has it.
  reached,
  seen,
  coming,

  /// No phone of theirs answers.
  notReached,
}

@immutable
class FbShelterPerson {
  const FbShelterPerson({
    required this.id,
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.state = FbShelterState.none,
    this.spoken,
  });

  final String id;
  final String name;
  final int colorIndex;
  final String? photoUrl;
  final FbShelterState state;

  /// Name and state for a screen reader: "Mehmet, geliyor".
  final String? spoken;
}

/// The family as an umbrella above something round: the big SOS button, or the time of
/// a running emergency. The faces stay where they are while their state changes.
class FbShelter extends StatelessWidget {
  const FbShelter({required this.people, required this.child, super.key});

  /// More than nine end with "+3".
  final List<FbShelterPerson> people;

  /// Something round of [size] in diameter.
  final Widget child;

  static const size = 216.0;
  static const _radius = 150.0;
  static const _face = 40.0;
  static const _max = 9;

  /// Room below the middle, with the ring of a hold button.
  static const _below = size / 2 + 14;
  static const _width = 2 * (_radius + _face / 2);
  static const _above = _radius + _face / 2;

  @override
  Widget build(BuildContext context) {
    final shown = people.length > _max
        ? people.take(_max - 1).toList()
        : people;
    final more = people.length - shown.length;
    final count = shown.length + (more > 0 ? 1 : 0);
    // 30 degrees apart, closer from six people on.
    final step = count < 2 ? 0.0 : math.min(30.0, 144 / (count - 1));
    final rtl = Directionality.of(context) == TextDirection.rtl;

    Widget place(int index, Widget face) {
      var degrees = (index - (count - 1) / 2) * step;
      if (rtl) degrees = -degrees;
      final angle = degrees * math.pi / 180;
      return Positioned(
        left: _width / 2 + _radius * math.sin(angle) - _face / 2,
        top: _above - _radius * math.cos(angle) - _face / 2,
        child: face,
      );
    }

    return FittedBox(
      fit: BoxFit.scaleDown,
      child: SizedBox(
        width: _width,
        height: _above + _below,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Positioned(
              left: 0,
              right: 0,
              top: _above,
              height: 0,
              child: OverflowBox(maxHeight: double.infinity, child: child),
            ),
            for (final (i, person) in shown.indexed) place(i, _Face(person)),
            if (more > 0) place(shown.length, _More(more)),
          ],
        ),
      ),
    );
  }
}

class _Face extends StatelessWidget {
  const _Face(this.person);

  final FbShelterPerson person;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (icon, background, foreground) = switch (person.state) {
      FbShelterState.none || FbShelterState.reached => (null, null, null),
      FbShelterState.seen => (FbIcons.check, c.card, c.ink),
      FbShelterState.coming => (FbIconsFill.personSimpleRun, c.safe, c.card),
      FbShelterState.notReached => (FbIcons.phoneSlash, c.warn, c.card),
    };
    // Before anything is known, and when nobody can be reached, a face is pale.
    final isPale = person.state == FbShelterState.notReached;
    return Semantics(
      label: person.spoken ?? person.name,
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: FbShelter._face,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Opacity(
              opacity: isPale ? 0.45 : 1,
              child: FbAvatar(
                name: person.name,
                colorIndex: person.colorIndex,
                photoUrl: person.photoUrl,
                size: FbShelter._face,
              ),
            ),
            if (icon != null)
              PositionedDirectional(
                end: -5,
                bottom: -5,
                child: Container(
                  width: 22,
                  height: 22,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: background,
                    border: Border.all(color: c.ground, width: 2),
                  ),
                  child: Icon(icon, size: 13, color: foreground),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _More extends StatelessWidget {
  const _More(this.count);

  final int count;

  @override
  Widget build(BuildContext context) => Semantics(
    label: context.format.number(count),
    excludeSemantics: true,
    child: Container(
      width: FbShelter._face,
      height: FbShelter._face,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: context.colors.line,
      ),
      child: Text(
        '+$count',
        textScaler: TextScaler.noScaling,
        style: context.type.label.tabular,
      ),
    ),
  );
}
