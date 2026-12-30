import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// Anything a finger can press. Calm feedback: a faint tone, no ripple.
class FbTap extends StatelessWidget {
  const FbTap({
    required this.child,
    required this.onTap,
    this.onLongPress,
    this.borderRadius = BorderRadius.zero,
    this.shape,
    this.color,
    this.pressedColor,
    this.side = BorderSide.none,
    super.key,
  });

  final Widget child;

  /// Null makes it plain content without any reaction.
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final BorderRadius borderRadius;

  /// Overrides [borderRadius], for example with a `CircleBorder`.
  final ShapeBorder? shape;
  final Color? color;
  final Color? pressedColor;
  final BorderSide side;

  @override
  Widget build(BuildContext context) {
    final border =
        shape ?? RoundedRectangleBorder(borderRadius: borderRadius, side: side);
    return Material(
      type: color == null ? MaterialType.transparency : MaterialType.canvas,
      color: color,
      shape: color == null && side == BorderSide.none && shape == null
          ? null
          : border,
      animationDuration: FbMotion.fast,
      child: InkWell(
        onTap: onTap,
        onLongPress: onLongPress,
        customBorder: border,
        highlightColor: pressedColor,
        child: child,
      ),
    );
  }
}
