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

/// Up to five round actions. The first and the last circle stand on the margins of the
/// page; large text gets rows of three.
class FbRoundActions extends StatelessWidget {
  const FbRoundActions({required this.actions, super.key})
    : assert(actions.length <= 5, 'Five at most');

  final List<FbRoundAction> actions;

  @override
  Widget build(BuildContext context) {
    if (context.textScale > 1.15) {
      return Padding(
        padding: FbSpace.page,
        child: Column(
          spacing: FbSpace.x4,
          children: [
            for (var i = 0; i < actions.length; i += 3)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (var j = i; j < i + 3; j++)
                    Expanded(
                      child: j < actions.length
                          ? actions[j]
                          : const SizedBox.shrink(),
                    ),
                ],
              ),
          ],
        ),
      );
    }
    return LayoutBuilder(
      builder: (context, space) {
        // Words may be a little wider than their circle.
        const circle = FbRoundAction.size;
        const inset = FbSpace.margin;
        final count = actions.length;
        final gap = count < 2
            ? 0.0
            : (space.maxWidth - 2 * inset - count * circle) / (count - 1);
        final cell = circle + (count < 5 ? 40.0 : gap);
        final side = inset - (cell - circle) / 2;
        return Padding(
          padding: EdgeInsets.symmetric(horizontal: side < 0 ? 0 : side),
          child: Row(
            mainAxisAlignment: count < 5
                ? MainAxisAlignment.spaceEvenly
                : MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final action in actions)
                SizedBox(width: cell, child: action),
            ],
          ),
        );
      },
    );
  }
}
