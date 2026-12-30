import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// A picture of the brand from `assets/pictures`: the small umbrella sheltering one
/// thing. Names: see that folder. Every picture has a version for the dark theme.
class FbPicture extends StatelessWidget {
  const FbPicture(
    this.name, {
    this.height = 148,
    this.themed = true,
    super.key,
  });

  final String name;
  final double height;

  /// Whether there is a second version for the dark theme.
  final bool themed;

  @override
  Widget build(BuildContext context) => SvgPicture.asset(
    'assets/pictures/$name${themed && context.colors.isDark ? '-dark' : ''}.svg',
    height: height,
    excludeFromSemantics: true,
    placeholderBuilder: (_) => SizedBox(height: height),
  );
}
