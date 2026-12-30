import 'package:flutter/widgets.dart';

/// A `FeatureModule.personCard` that begins with yellow, because something is asked of
/// this person now. The sheet that shows it goes on with `sun` up to its own edge, and
/// what lies above the card, the handle and the cross, stands there in `onSun`.
class SunCard extends StatelessWidget {
  const SunCard({required this.child, super.key});

  final Widget child;

  @override
  Widget build(BuildContext context) => child;
}
