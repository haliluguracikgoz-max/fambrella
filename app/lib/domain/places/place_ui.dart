import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';

/// The sign of a place wherever it stands in a list. A person is a disc, a place is a
/// ring.
class PlaceRing extends StatelessWidget {
  const PlaceRing(this.icon, {this.isLit = false, super.key});

  final IconData icon;

  /// The one that is chosen.
  final bool isLit;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AnimatedContainer(
      duration: FbMotion.fast,
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: isLit ? c.sun : c.sun.withValues(alpha: 0),
        border: Border.all(
          color: isLit ? c.sun : c.inkSoft.withValues(alpha: 0.5),
          width: 1.5,
        ),
      ),
      child: Icon(icon, color: isLit ? c.onSun : c.ink),
    );
  }
}

/// The row that stands for a place in every list.
class PlaceRow extends StatelessWidget {
  const PlaceRow({
    required this.name,
    required this.icon,
    required this.onTap,
    this.isLit = false,
    this.trailing,
    super.key,
  });

  final String name;
  final IconData icon;
  final VoidCallback? onTap;
  final bool isLit;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => FbRow(
    leading: PlaceRing(icon, isLit: isLit),
    title: name,
    trailing: trailing,
    onTap: onTap,
  );
}
