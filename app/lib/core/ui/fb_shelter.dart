import 'dart:math' as math;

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
class FbShelter extends StatelessWidget {
  const FbShelter({
    required this.people,
    required this.child,
    this.onTap,
    super.key,
  });

  /// More than nine end with "+3".
  final List<FbShelterPerson> people;

  /// Something round of [size] in diameter.
  final Widget child;

  /// A face was touched: say its state in words, or choose this person.
  final ValueChanged<FbShelterPerson>? onTap;

  static const size = 216.0;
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

  /// Room above the middle: also for the finger on the topmost face.
  static const _above = _radius + _touch / 2;

  @override
  Widget build(BuildContext context) {
    final shown = people.length > _max
        ? people.take(_max - 1).toList()
        : people;
    final more = people.length - shown.length;
    final count = shown.length + (more > 0 ? 1 : 0);
    // 30 degrees apart, closer from six people on.
    final step = count < 2 ? 0.0 : math.min(30.0, 132 / (count - 1));
    final rtl = Directionality.of(context) == TextDirection.rtl;
    double angleOf(int index) {
      final degrees = (index - (count - 1) / 2) * step;
      return (rtl ? -degrees : degrees) * math.pi / 180;
    }

    return FittedBox(
      fit: BoxFit.scaleDown,
      child: SizedBox(
        width: _width,
        height: _above + _below,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            // A real box: what only overflows is drawn, but never feels a finger.
            Positioned(
              left: _width / 2 - _below,
              top: _above - _below,
              width: 2 * _below,
              height: 2 * _below,
              child: Center(child: child),
            ),
            for (final (i, person) in shown.indexed)
              _Face(
                person,
                key: ValueKey(person.id),
                angle: angleOf(i),
                onTap: onTap == null ? null : () => onTap!(person),
              ),
            if (more > 0)
              _at(angleOf(shown.length), _radius, _face, _More(more)),
          ],
        ),
      ),
    );
  }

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
    return AnimatedBuilder(
      animation: _near,
      builder: (context, _) {
        final near = _near.value;
        final shows = near.clamp(0.0, 1.0);
        double between(double arc, double disc) => arc + (disc - arc) * near;
        return FbShelter._at(
          widget.angle,
          between(FbShelter._radius, FbShelter._nearRadius),
          FbShelter._touch,
          Semantics(
            button: widget.onTap != null,
            label: person.spoken ?? [person.name, ?words].join(', '),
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
