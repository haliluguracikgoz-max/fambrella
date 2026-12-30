import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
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

  /// On a round `card` with the soft shadow, for what floats above the map.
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
          color: _floating ? c.card : null,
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
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: context.type.caption.tinted(color),
            ),
          ],
        ),
      ),
    );
  }
}

/// Up to five round actions. Of five, the first and the last circle stand on the margins
/// of the page; fewer share the width evenly. Large text gets rows of three.
class FbRoundActions extends StatelessWidget {
  const FbRoundActions({required this.actions, super.key})
    : assert(actions.length <= 5, 'Five at most');

  final List<FbRoundAction> actions;

  @override
  Widget build(BuildContext context) {
    final isLarge = context.textScale > 1.15;
    final perRow = switch (actions.length) {
      5 when isLarge => 3,
      4 when isLarge => 2,
      final count => count,
    };
    if (perRow == 5) return LayoutBuilder(builder: _marginToMargin);
    return Padding(
      padding: FbSpace.page,
      child: Column(
        spacing: FbSpace.x4,
        children: [
          for (final row in actions.slices(math.max(1, perRow)))
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (var i = 0; i < perRow; i++)
                  Expanded(child: i < row.length ? row[i] : const SizedBox()),
              ],
            ),
        ],
      ),
    );
  }

  Widget _marginToMargin(BuildContext context, BoxConstraints space) {
    // Words may be a little wider than their circle.
    const circle = FbRoundAction.size;
    const inset = FbSpace.margin;
    final gap = (space.maxWidth - 2 * inset - 5 * circle) / 4;
    final cell = circle + gap;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: math.max(0, inset - gap / 2)),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final action in actions) SizedBox(width: cell, child: action),
        ],
      ),
    );
  }
}
