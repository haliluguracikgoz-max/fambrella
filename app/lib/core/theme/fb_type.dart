import 'package:flutter/material.dart';

/// The six type roles of `docs/DESIGN.md`. Read them with `context.type`.
///
/// Latin letters and digits always come from Figtree and Arabic letters from
/// IBM Plex Sans Arabic, so a Turkish name inside an Arabic sentence keeps all
/// its letters. In Arabic every line is 4 px taller and nothing is tightened.
@immutable
class FbType extends ThemeExtension<FbType> {
  const FbType({
    required this.display,
    required this.title,
    required this.heading,
    required this.body,
    required this.label,
    required this.caption,
  });

  factory FbType.forLanguage({required bool arabic, required Color ink}) {
    TextStyle role(FontWeight weight, double size, double line, double track) {
      return TextStyle(
        fontFamily: family,
        fontFamilyFallback: fallback,
        fontWeight: weight,
        fontSize: size,
        height: (arabic ? line + 4 : line) / size,
        letterSpacing: arabic ? 0 : track,
        leadingDistribution: TextLeadingDistribution.even,
        color: ink,
      );
    }

    return FbType(
      display: role(FontWeight.w600, 34, 40, -0.8),
      title: role(FontWeight.w600, 26, 32, -0.5),
      heading: role(FontWeight.w600, 19, 26, -0.2),
      body: role(FontWeight.w400, 16, 24, 0),
      label: role(FontWeight.w600, 15, 20, 0),
      caption: role(FontWeight.w500, 13, 18, 0),
    );
  }

  static const family = 'Figtree';
  static const fallback = ['PlexArabic'];

  /// Welcome screen, one big number.
  final TextStyle display;

  /// Page title.
  final TextStyle title;

  /// Section and sheet title.
  final TextStyle heading;
  final TextStyle body;

  /// Buttons, names, anything that has to stand out at body size.
  final TextStyle label;

  /// The smallest text there is.
  final TextStyle caption;

  @override
  FbType copyWith() => this;

  @override
  FbType lerp(FbType? other, double t) {
    if (other == null || identical(other, this)) return this;
    TextStyle mix(TextStyle a, TextStyle b) => TextStyle.lerp(a, b, t)!;
    return FbType(
      display: mix(display, other.display),
      title: mix(title, other.title),
      heading: mix(heading, other.heading),
      body: mix(body, other.body),
      label: mix(label, other.label),
      caption: mix(caption, other.caption),
    );
  }
}

extension FbTextStyle on TextStyle {
  /// Digits of equal width, for times, counters, distances and battery.
  TextStyle get tabular =>
      copyWith(fontFeatures: const [FontFeature.tabularFigures()]);

  TextStyle tinted(Color color) => copyWith(color: color);
}
