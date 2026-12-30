import 'dart:async';

import 'package:fambrella/features/places/data/place_size.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// How large a place is. The thumb jumps from step to step, each with a light tick.
///
/// It is as wide as the screen, so that the finger is felt beside the thumb as well.
class SizeSlider extends StatelessWidget {
  const SizeSlider({required this.metres, required this.onChanged, super.key});

  final double metres;

  /// Null while nothing can be changed.
  final ValueChanged<double>? onChanged;

  static const _thumb = 28.0;
  static const _track = 4.0;
  static const _quick = Duration(milliseconds: 120);

  void _choose(double next) {
    if (next == metres) return;
    unawaited(HapticFeedback.selectionClick());
    onChanged?.call(next);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final format = context.format;
    final larger = PlaceSize.beside(metres, larger: true);
    final smaller = PlaceSize.beside(metres, larger: false);
    return Semantics(
      slider: true,
      enabled: onChanged != null,
      label: context.l10n.placesSize,
      value: format.distance(metres),
      increasedValue: format.distance(larger),
      decreasedValue: format.distance(smaller),
      onIncrease: () => _choose(larger),
      onDecrease: () => _choose(smaller),
      child: LayoutBuilder(
        builder: (context, space) {
          // The thumb stays between the margins, away from the edge of the phone, where
          // a finger would go back.
          final way = space.maxWidth - 2 * FbSpace.margin - _thumb;
          final at = way * PlaceSize.positionOf(metres);
          void touch(Offset finger) {
            final x = Directionality.of(context) == TextDirection.rtl
                ? space.maxWidth - finger.dx
                : finger.dx;
            _choose(PlaceSize.stepAt((x - FbSpace.margin - _thumb / 2) / way));
          }

          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            excludeFromSemantics: true,
            onTapUp: onChanged == null
                ? null
                : (details) => touch(details.localPosition),
            onHorizontalDragStart: onChanged == null
                ? null
                : (details) => touch(details.localPosition),
            onHorizontalDragUpdate: onChanged == null
                ? null
                : (details) => touch(details.localPosition),
            child: Padding(
              padding: FbSpace.page,
              child: SizedBox(
                height: FbSize.touch,
                child: Stack(
                  alignment: AlignmentDirectional.centerStart,
                  children: [
                    _Bar(color: c.isDark ? _restDark : _rest),
                    AnimatedContainer(
                      duration: _quick,
                      width: at + _thumb / 2,
                      child: _Bar(color: c.ink),
                    ),
                    AnimatedPositionedDirectional(
                      duration: _quick,
                      start: at,
                      child: Container(
                        width: _thumb,
                        height: _thumb,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: c.card,
                          border: Border.all(color: c.ink, width: 2),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  // check:ignore the grey of a sheet's handle, for which the theme has no name
  static const _rest = Color(0xFFD2D8E3);
  // check:ignore the same in the dark
  static const _restDark = Color(0xFF3A4763);
}

class _Bar extends StatelessWidget {
  const _Bar({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: color,
      borderRadius: const BorderRadius.all(Radius.circular(2)),
    ),
    child: const SizedBox(height: SizeSlider._track, width: double.infinity),
  );
}
