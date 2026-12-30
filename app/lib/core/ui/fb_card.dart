import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/material.dart';

/// An object you can act on as a whole: a trip, a list, an SOS. Never inside
/// another card, and not for grouping; use `FbGroup` and space for that.
class FbCard extends StatelessWidget {
  const FbCard({
    required this.child,
    this.onTap,
    this.padding = const EdgeInsets.all(16),
    super.key,
  });

  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return FbTap(
      onTap: onTap,
      color: c.card,
      borderRadius: FbRadius.cardAll,
      side: BorderSide(color: c.line),
      child: Padding(padding: padding, child: child),
    );
  }
}
