import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The family around the own face: who can reach this phone. [isPale] when nobody can.
class FamilyArc extends StatelessWidget {
  const FamilyArc({
    required this.me,
    required this.others,
    required this.myState,
    this.isPale = false,
    super.key,
  });

  final Member me;
  final List<Member> others;
  final FbPersonState myState;
  final bool isPale;

  static const _own = 112.0;
  static const _face = 44.0;
  static const _radius = 124.0;
  static const _max = 7;

  static Widget _avatar(Member who, double size, FbPersonState state) =>
      FbAvatar(
        name: who.name,
        colorIndex: who.colorIndex,
        photoUrl: who.photoUrl,
        size: size,
        state: state,
      );

  @override
  Widget build(BuildContext context) {
    final shown = others.take(others.length > _max ? _max - 1 : _max).toList();
    final more = others.length - shown.length;
    final count = shown.length + (more > 0 ? 1 : 0);
    final step = count < 2
        ? 0.0
        : math.min(30, 150 / (count - 1)) * math.pi / 180;
    const height = _radius + _face / 2 + _own / 2;
    const width = 2 * _radius + _face;

    Widget at(int index, Widget face) {
      final angle = (index - (count - 1) / 2) * step;
      return PositionedDirectional(
        start: width / 2 + _radius * math.sin(angle) - _face / 2,
        top: _radius - _radius * math.cos(angle),
        width: _face,
        height: _face,
        child: face,
      );
    }

    return ExcludeSemantics(
      child: Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: SizedBox(
            width: width,
            height: height,
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Align(
                  alignment: Alignment.bottomCenter,
                  child: _avatar(me, _own, myState),
                ),
                for (final (i, person) in shown.indexed)
                  at(
                    i,
                    _avatar(
                      person,
                      _face,
                      isPale ? FbPersonState.waiting : FbPersonState.ok,
                    ),
                  ),
                if (more > 0) at(count - 1, FbMoreFaces(more, size: _face)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
