import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_measure.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// An icon that does something. [label] is spoken and shown on a long press.
class FbIconButton extends StatelessWidget {
  const FbIconButton(
    this.icon, {
    required this.label,
    required this.onPressed,
    this.color,
    super.key,
  }) : _floating = false;

  /// On a round `card` with the soft shadow, for what floats above the map. In the dark
  /// it is `line`, or it would sink into the streets.
  const FbIconButton.floating(
    this.icon, {
    required this.label,
    required this.onPressed,
    this.color,
    super.key,
  }) : _floating = true;

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color? color;
  final bool _floating;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final button = Tooltip(
      message: label,
      excludeFromSemantics: true,
      child: Semantics(
        button: true,
        enabled: onPressed != null,
        label: label,
        child: FbTap(
          onTap: onPressed,
          shape: const CircleBorder(),
          color: _floating ? (c.isDark ? c.line : c.card) : null,
          child: SizedBox.square(
            dimension: FbSize.touch,
            child: Icon(
              icon,
              color: onPressed == null ? c.inkSoft : color ?? c.ink,
            ),
          ),
        ),
      ),
    );
    if (!_floating) return button;
    return DecoratedBox(
      decoration: ShapeDecoration(
        shape: const CircleBorder(),
        shadows: [fbShadow(context)],
      ),
      child: button,
    );
  }
}

/// The one soft shadow of the product, only for what floats above the map.
BoxShadow fbShadow(BuildContext context) => BoxShadow(
  color: context.colors.shadow,
  blurRadius: 24,
  offset: const Offset(0, 6),
);

/// A round quiet button with its words below, five to a row on a person's page.
class FbRoundAction extends StatelessWidget {
  const FbRoundAction({
    required this.icon,
    required this.label,
    required this.onPressed,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  static const size = 52.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = onPressed == null ? c.inkSoft : c.ink;
    return Semantics(
      button: true,
      enabled: onPressed != null,
      label: label,
      excludeSemantics: true,
      onTap: onPressed,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onPressed,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FbTap(
              onTap: onPressed,
              shape: CircleBorder(side: BorderSide(color: c.line)),
              color: c.card,
              child: SizedBox.square(
                dimension: size,
                child: Icon(icon, color: color),
              ),
            ),
            const SizedBox(height: 8),
            FbWholeWords(
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: context.type.caption.tinted(color),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Up to five round actions. The first circle stands on the margin; four and five run
/// to the other one, fewer keep the distance of four. Large text and long words get rows
/// of three, and two by two for four.
class FbRoundActions extends StatelessWidget {
  const FbRoundActions({required this.actions, super.key})
    : assert(actions.length <= 5, 'Five at most');

  final List<FbRoundAction> actions;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) {
      final width = space.maxWidth - 2 * FbSpace.margin;
      // From one circle to the next.
      final pitch =
          (width - FbRoundAction.size) / (actions.length == 5 ? 4 : 3);
      // Words may be a little wider than their circle.
      final cell = math.min(pitch, FbRoundAction.size + 2 * FbSpace.margin);
      if (context.textScale > 1.15 || _scaleIn(context, cell) < 1) {
        final columns = actions.length == 4 ? 2 : 3;
        return _oneSize(context, cell: width / columns, child: _rows(columns));
      }
      return _oneSize(
        context,
        cell: cell,
        child: Padding(
          padding: EdgeInsetsDirectional.only(
            start: FbSpace.margin - (cell - FbRoundAction.size) / 2,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: pitch - cell,
            children: [
              for (final action in actions)
                SizedBox(width: cell, child: action),
            ],
          ),
        ),
      );
    },
  );

  Widget _rows(int columns) => Padding(
    padding: FbSpace.page,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      spacing: FbSpace.x4,
      children: [
        for (final row in actions.slices(columns))
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var i = 0; i < columns; i++)
                Expanded(child: i < row.length ? row[i] : const SizedBox()),
            ],
          ),
      ],
    ),
  );

  /// No word breaks in the middle: all of them stop growing where the longest one fills
  /// its place.
  Widget _oneSize(
    BuildContext context, {
    required double cell,
    required Widget child,
  }) => MediaQuery.withClampedTextScaling(
    maxScaleFactor: _scaleIn(context, cell),
    child: child,
  );

  double _scaleIn(BuildContext context, double cell) => scaleThatFits(
    context,
    [for (final action in actions) ...action.label.split(' ')],
    style: context.type.caption,
    width: cell - 4,
  );
}
