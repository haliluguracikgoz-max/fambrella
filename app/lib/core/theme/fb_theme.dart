import 'package:fambrella/core/theme/fb_colors.dart';
import 'package:fambrella/core/theme/fb_metrics.dart';
import 'package:fambrella/core/theme/fb_type.dart';
import 'package:flutter/material.dart';

export 'package:fambrella/core/theme/fb_colors.dart';
export 'package:fambrella/core/theme/fb_metrics.dart';
export 'package:fambrella/core/theme/fb_type.dart';

extension FbThemeContext on BuildContext {
  FbColors get colors => Theme.of(this).extension<FbColors>()!;
  FbType get type => Theme.of(this).extension<FbType>()!;

  /// True when the person asked the phone for less motion: fades only.
  bool get reduceMotion => MediaQuery.disableAnimationsOf(this);

  /// How much larger than normal text is. Layouts change shape above 1.4.
  double get textScale => MediaQuery.textScalerOf(this).scale(16) / 16;
}

/// Material widgets are themed too, so that a stray one still looks at home.
ThemeData fbTheme({required Brightness brightness, required bool arabic}) {
  final c = brightness == Brightness.dark ? FbColors.dark : FbColors.light;
  final t = FbType.forLanguage(arabic: arabic, ink: c.ink);
  final scheme = ColorScheme(
    brightness: brightness,
    primary: c.action,
    onPrimary: c.onAction,
    secondary: c.rain,
    onSecondary: c.isDark ? FbColors.inkOnTint : Colors.white,
    error: c.sosText,
    onError: c.isDark ? FbColors.inkOnTint : Colors.white,
    surface: c.card,
    onSurface: c.ink,
    onSurfaceVariant: c.inkSoft,
    outline: c.line,
    outlineVariant: c.line,
    surfaceTint: Colors.transparent,
  );
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: c.ground,
    canvasColor: c.ground,
    dividerColor: c.line,
    fontFamily: FbType.family,
    fontFamilyFallback: FbType.fallback,
    textTheme: TextTheme(
      displayLarge: t.display,
      displayMedium: t.display,
      displaySmall: t.display,
      headlineLarge: t.title,
      headlineMedium: t.title,
      headlineSmall: t.title,
      titleLarge: t.heading,
      titleMedium: t.label,
      titleSmall: t.label,
      bodyLarge: t.body,
      bodyMedium: t.body,
      bodySmall: t.caption,
      labelLarge: t.label,
      labelMedium: t.caption,
      labelSmall: t.caption,
    ),
    iconTheme: IconThemeData(color: c.ink, size: FbSize.icon),
    splashFactory: NoSplash.splashFactory,
    highlightColor: c.ink.withValues(alpha: 0.05),
    hoverColor: c.ink.withValues(alpha: 0.03),
    focusColor: c.rain.withValues(alpha: 0.12),
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: c.rain,
      selectionColor: c.rain.withValues(alpha: 0.24),
      selectionHandleColor: c.rain,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.ink),
    // What a button is called, while it is held.
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: c.action,
        borderRadius: FbRadius.fieldAll,
      ),
      textStyle: t.caption.tinted(c.onAction),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      margin: FbSpace.page,
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: FbPageTransitions(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      },
    ),
    extensions: [c, t],
  );
}

/// Pages slide in a little from the side the language reads towards and fade.
/// With reduced motion they only fade.
class FbPageTransitions extends PageTransitionsBuilder {
  const FbPageTransitions();

  @override
  Duration get transitionDuration => FbMotion.fast;

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final eased = CurvedAnimation(parent: animation, curve: FbMotion.ease);
    final fade = FadeTransition(opacity: eased, child: child);
    if (context.reduceMotion) return fade;
    return SlideTransition(
      position: Tween(
        begin: const Offset(0.06, 0),
        end: Offset.zero,
      ).animate(eased),
      textDirection: Directionality.of(context),
      child: fade,
    );
  }
}
