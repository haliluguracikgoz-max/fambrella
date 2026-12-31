import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

@immutable
class FbShelterPerson {
  const FbShelterPerson({
    required this.id,
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.state = FbPersonState.ok,
    this.spoken,
  });

  final String id;
  final String name;
  final int colorIndex;
  final String? photoUrl;

  /// What this person knows, from `waiting` to `coming`. At rest: `ok`.
  final FbPersonState state;

  /// For a screen reader, instead of the name and the words of [state].
  final String? spoken;
}

/// The family as an umbrella above something round: the big SOS button, the time of a
/// running emergency, a siren. The faces keep their places while their state changes;
/// whoever is coming grows and leans on the disc.
class FbShelter extends StatefulWidget {
  const FbShelter({
    required this.people,
    required this.child,
    this.onTap,
    this.onMore,
    super.key,
  });

  /// Nine circles at most: of eleven people the last one says "+3". Whoever answers from
  /// behind it gets the place of somebody who has not answered.
  final List<FbShelterPerson> people;

  /// Something round of [size] in diameter.
  final Widget child;

  /// A face was touched: say its state in words, or choose this person.
  final ValueChanged<FbShelterPerson>? onTap;

  /// The last circle was touched: show everybody.
  final VoidCallback? onMore;

  static const size = 216.0;

  /// Of the whole picture. In a lower place it becomes smaller.
  static const height = above + _below;

  /// From its upper edge to the middle of the round thing. Also room for the finger on
  /// the topmost face.
  static const above = _radius + _touch / 2;
  static const _radius = 150.0;
  static const _nearRadius = 134.0;
  static const _face = 40.0;
  static const _nearFace = 56.0;

  /// Room for the finger around a face.
  static const _touch = 64.0;
  static const _max = 9;

  /// Room below the middle, with the ring of a hold button.
  static const _below = size / 2 + 14;
  static const _width = 2 * (_radius + _face / 2);

  /// Who sits where. Nobody moves without a need.
  static List<String> _seat(List<FbShelterPerson> people, List<String> before) {
    if (people.length <= _max) return [for (final person in people) person.id];
    final byId = {for (final person in people) person.id: person};
    bool isHeard(String id) => switch (byId[id]!.state) {
      FbPersonState.seen || FbPersonState.coming || FbPersonState.sos => true,
      _ => false,
    };

    final seats = before.where(byId.containsKey).take(_max - 1).toList();
    final standing = byId.keys.whereNot(seats.contains).toList();
    while (seats.length < _max - 1) {
      seats.add(standing.removeAt(0));
    }
    for (final id in standing.where(isHeard)) {
      final pale = seats.lastIndexWhere((id) => byId[id]!.state.dimmed);
      final silent = pale < 0
          ? seats.lastIndexWhere((id) => !isHeard(id))
          : pale;
      if (silent < 0) break;
      seats[silent] = id;
    }
    return seats;
  }

  /// The angle of every seat from the top, in degrees. 30 apart, closer from six people
  /// on. Whoever is coming is larger, and the neighbours make room: nobody covers the sign
  /// of somebody else's answer.
  static List<double> _anglesOf(List<bool> isComing) {
    if (isComing.isEmpty) return const [];
    final count = isComing.length;
    final step = count < 2 ? 0.0 : math.min(30.0, 132 / (count - 1));
    final halves = [
      for (final isNear in isComing) isNear ? _nearFace / 2 + 4 : _face / 2 + 2,
    ];
    final gaps = [
      for (var i = 1; i < count; i++)
        if (isComing[i - 1] || isComing[i])
          math.max(
            step,
            (halves[i - 1] + halves[i]) / _nearRadius * 180 / math.pi,
          )
        else
          step,
    ];
    // Not below the middle of the round thing.
    final closer = math.min(1, 150 / gaps.sum.clamp(1, double.infinity));
    var angle = -gaps.sum * closer / 2;
    return [angle, for (final gap in gaps) angle += gap * closer];
  }

  @override
  State<FbShelter> createState() => _FbShelterState();
}

class _FbShelterState extends State<FbShelter> {
  late List<String> _seats = FbShelter._seat(widget.people, const []);

  static const _radius = FbShelter._radius;
  static const _above = FbShelter.above;
  static const _below = FbShelter._below;
  static const _width = FbShelter._width;

  @override
  void didUpdateWidget(FbShelter oldWidget) {
    super.didUpdateWidget(oldWidget);
    _seats = FbShelter._seat(widget.people, _seats);
  }

  @override
  Widget build(BuildContext context) {
    final onTap = widget.onTap;
    final byId = {for (final person in widget.people) person.id: person};
    final shown = [for (final id in _seats) byId[id]!];
    final more = widget.people.length - shown.length;
    final angles = FbShelter._anglesOf([
      for (final person in shown) person.state == FbPersonState.coming,
      if (more > 0) false,
    ]);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    double angleOf(int index) =>
        (rtl ? -angles[index] : angles[index]) * math.pi / 180;

    return FittedBox(
      fit: BoxFit.scaleDown,
      child: SizedBox(
        width: _width,
        height: FbShelter.height,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            // A real box: what only overflows is drawn, but never feels a finger.
            Positioned(
              left: _width / 2 - _below,
              top: _above - _below,
              width: 2 * _below,
              height: 2 * _below,
              child: Center(child: widget.child),
            ),
            if (more > 0)
              _Moving(
                to: angleOf(shown.length),
                builder: (angle) => _at(
                  angle,
                  _radius,
                  FbShelter._touch,
                  _More(more, onTap: widget.onMore),
                ),
              ),
            // Where it is narrow, no neighbour covers the sign of an answer.
            for (final (i, person) in shown.indexed.sortedBy<num>(
              (seat) => _layerOf(seat.$2.state),
            ))
              _Face(
                person,
                key: ValueKey(person.id),
                angle: angleOf(i),
                onTap: onTap == null ? null : () => onTap(person),
              ),
          ],
        ),
      ),
    );
  }

  static int _layerOf(FbPersonState state) => switch (state) {
    FbPersonState.coming || FbPersonState.sos => 3,
    FbPersonState.seen => 2,
    _ => state.dimmed ? 0 : 1,
  };

  /// A square of [side] whose middle stands on the arc.
  static Widget _at(double angle, double radius, double side, Widget child) =>
      Positioned(
        left: _width / 2 + radius * math.sin(angle) - side / 2,
        top: _above - radius * math.cos(angle) - side / 2,
        width: side,
        height: side,
        child: child,
      );
}

/// Moves aside softly for a neighbour who becomes larger.
class _Moving extends StatelessWidget {
  const _Moving({required this.to, required this.builder});

  final double to;
  final Widget Function(double angle) builder;

  @override
  Widget build(BuildContext context) => context.reduceMotion
      ? builder(to)
      : TweenAnimationBuilder(
          tween: Tween(end: to),
          duration: FbMotion.fast,
          curve: FbMotion.ease,
          builder: (_, angle, _) => builder(angle),
        );
}

class _Face extends StatefulWidget {
  const _Face(
    this.person, {
    required this.angle,
    required this.onTap,
    super.key,
  });

  final FbShelterPerson person;
  final double angle;
  final VoidCallback? onTap;

  @override
  State<_Face> createState() => _FaceState();
}

class _FaceState extends State<_Face> with SingleTickerProviderStateMixin {
  /// 0 on the arc, 1 leaning on the disc.
  late final _near = AnimationController.unbounded(vsync: this, value: _target);

  double get _target => widget.person.state == FbPersonState.coming ? 1 : 0;

  @override
  void didUpdateWidget(_Face oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.person.state == widget.person.state) return;
    if (context.reduceMotion) {
      _near.value = _target;
    } else {
      _near.animateWith(
        SpringSimulation(FbMotion.spring, _near.value, _target, _near.velocity),
      );
    }
  }

  @override
  void dispose() {
    _near.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final person = widget.person;
    final words = person.state.words(context.l10n);
    final ground = context.colors.ground;
    return _Moving(
      to: widget.angle,
      builder: (angle) => AnimatedBuilder(
        animation: _near,
        builder: (context, _) {
          final near = _near.value;
          final shows = near.clamp(0.0, 1.0);
          double between(double arc, double disc) => arc + (disc - arc) * near;
          return _FbShelterState._at(
            angle,
            between(FbShelter._radius, FbShelter._nearRadius),
            FbShelter._touch,
            Semantics(
              button: widget.onTap != null,
              label:
                  person.spoken ??
                  [person.name, ?words].join(context.format.comma),
              excludeSemantics: true,
              onTap: widget.onTap,
              child: GestureDetector(
                behavior: widget.onTap == null
                    ? HitTestBehavior.deferToChild
                    : HitTestBehavior.opaque,
                onTap: widget.onTap,
                child: Center(
                  child: DecoratedBox(
                    // Keeps the face apart from the disc it leans on.
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: ground.withValues(alpha: shows),
                      border: Border.all(
                        color: ground.withValues(alpha: shows),
                        width: 4 * shows,
                        strokeAlign: BorderSide.strokeAlignOutside,
                      ),
                    ),
                    child: AnimatedSwitcher(
                      duration: FbMotion.fast,
                      child: FbAvatar(
                        key: ValueKey(person.state),
                        name: person.name,
                        colorIndex: person.colorIndex,
                        photoUrl: person.photoUrl,
                        size: between(FbShelter._face, FbShelter._nearFace),
                        state: person.state,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _More extends StatelessWidget {
  const _More(this.count, {required this.onTap});

  final int count;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: onTap != null,
    label: context.l10n.coreMorePeople(n: count),
    excludeSemantics: true,
    onTap: onTap,
    child: GestureDetector(
      behavior: onTap == null
          ? HitTestBehavior.deferToChild
          : HitTestBehavior.opaque,
      onTap: onTap,
      child: Center(child: FbMoreFaces(count, size: FbShelter._face)),
    ),
  );
}
