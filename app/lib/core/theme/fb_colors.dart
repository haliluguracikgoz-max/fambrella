import 'package:flutter/material.dart';

/// The colour tokens of `docs/DESIGN.md`. Read them with `context.colors`.
@immutable
class FbColors extends ThemeExtension<FbColors> {
  const FbColors({
    required this.brightness,
    required this.ink,
    required this.inkSoft,
    required this.ground,
    required this.card,
    required this.line,
    required this.action,
    required this.onAction,
    required this.canopy,
    required this.onCanopy,
    required this.rain,
    required this.rainSoft,
    required this.sos,
    required this.onSos,
    required this.sosSoft,
    required this.sosText,
    required this.safe,
    required this.safeSoft,
    required this.warn,
    required this.warnSoft,
    required this.sunSoft,
    required this.shadow,
  });

  final Brightness brightness;

  /// Text and icons.
  final Color ink;

  /// Secondary text.
  final Color inkSoft;

  /// Screen background.
  final Color ground;

  /// Sheets, cards, fields.
  final Color card;

  /// Hairlines and outlines.
  final Color line;

  /// Primary button.
  final Color action;
  final Color onAction;

  /// The umbrella band.
  final Color canopy;
  final Color onCanopy;

  /// Links, focus, switches.
  final Color rain;
  final Color rainSoft;

  /// Emergencies only.
  final Color sos;
  final Color onSos;
  final Color sosSoft;

  /// Text on [sosSoft] and destructive actions.
  final Color sosText;

  /// I'm OK, arrived, taken.
  final Color safe;
  final Color safeSoft;

  /// Low battery, late, missed.
  final Color warn;
  final Color warnSoft;

  /// Rare tinted surface next to the accent.
  final Color sunSoft;

  /// The one soft shadow, only for what floats above the map.
  final Color shadow;

  /// The disc of whoever has no colour of their own: "+7", and people outside the family.
  Color get plus => isDark ? const Color(0xFF33405C) : const Color(0xFFDEE3ED);

  /// The empty ring of a choice or a check. Stands out 3 to 1 on [card] and [ground].
  Color get ring => inkSoft.withValues(alpha: 0.75);

  /// The one accent. Once per screen: the lit panel or the current item.
  Color get sun => sunColor;
  Color get onSun => inkOnTint;

  bool get isDark => brightness == Brightness.dark;

  /// Background of a member's avatar, marker ring and calendar dots.
  Color tint(int colorIndex) => tints[colorIndex % tints.length];

  static const sunColor = Color(0xFFFFC42E);

  /// Text on [sun] and on every member tint, in both themes.
  static const inkOnTint = Color(0xFF141E33);

  /// Low battery and late on the dark canopy, where [warn] would be too dim.
  static const warnOnCanopy = Color(0xFFFFB964);

  /// Seen and coming on the canopy, for the same reason.
  static const safeOnCanopy = Color(0xFF4FCB9A);

  static const tints = <Color>[
    Color(0xFFE1C487),
    Color(0xFFF4B894),
    Color(0xFFFAB1B2),
    Color(0xFFEBB3DD),
    Color(0xFFCBBDF9),
    Color(0xFFACC7FF),
    Color(0xFF89D4F1),
    Color(0xFF96D9B4),
  ];

  static const light = FbColors(
    brightness: Brightness.light,
    ink: Color(0xFF141E33),
    inkSoft: Color(0xFF5B6680),
    ground: Color(0xFFF6F7FA),
    card: Color(0xFFFFFFFF),
    line: Color(0xFFE3E7EF),
    action: Color(0xFF141E33),
    onAction: Color(0xFFFFFFFF),
    canopy: Color(0xFF141E33),
    onCanopy: Color(0xFFFFFFFF),
    rain: Color(0xFF2D5BD8),
    rainSoft: Color(0xFFEAF0FE),
    sos: Color(0xFFD4213A),
    onSos: Color(0xFFFFFFFF),
    sosSoft: Color(0xFFFDE8EB),
    sosText: Color(0xFFB81A31),
    safe: Color(0xFF0F7B55),
    safeSoft: Color(0xFFE0F4EC),
    warn: Color(0xFF9A5300),
    warnSoft: Color(0xFFFFEFD9),
    sunSoft: Color(0xFFFFF4D6),
    shadow: Color(0x1A141E33),
  );

  static const dark = FbColors(
    brightness: Brightness.dark,
    ink: Color(0xFFF2F4F9),
    inkSoft: Color(0xFFA3ADC4),
    ground: Color(0xFF0B1220),
    card: Color(0xFF141D30),
    line: Color(0xFF243049),
    action: Color(0xFFF2F4F9),
    onAction: Color(0xFF141E33),
    canopy: Color(0xFF1B2740),
    onCanopy: Color(0xFFF2F4F9),
    rain: Color(0xFF8FB0FF),
    rainSoft: Color(0xFF1A284A),
    sos: Color(0xFFFF5D70),
    onSos: Color(0xFF141E33),
    sosSoft: Color(0xFF3B141C),
    sosText: Color(0xFFFF8A97),
    safe: Color(0xFF4FCB9A),
    safeSoft: Color(0xFF10342A),
    warn: Color(0xFFFFB964),
    warnSoft: Color(0xFF38270F),
    sunSoft: Color(0xFF332A12),
    shadow: Color(0x59000000),
  );

  @override
  FbColors copyWith() => this;

  @override
  FbColors lerp(FbColors? other, double t) {
    if (other == null || identical(other, this)) return this;
    Color mix(Color a, Color b) => Color.lerp(a, b, t)!;
    return FbColors(
      brightness: t < 0.5 ? brightness : other.brightness,
      ink: mix(ink, other.ink),
      inkSoft: mix(inkSoft, other.inkSoft),
      ground: mix(ground, other.ground),
      card: mix(card, other.card),
      line: mix(line, other.line),
      action: mix(action, other.action),
      onAction: mix(onAction, other.onAction),
      canopy: mix(canopy, other.canopy),
      onCanopy: mix(onCanopy, other.onCanopy),
      rain: mix(rain, other.rain),
      rainSoft: mix(rainSoft, other.rainSoft),
      sos: mix(sos, other.sos),
      onSos: mix(onSos, other.onSos),
      sosSoft: mix(sosSoft, other.sosSoft),
      sosText: mix(sosText, other.sosText),
      safe: mix(safe, other.safe),
      safeSoft: mix(safeSoft, other.safeSoft),
      warn: mix(warn, other.warn),
      warnSoft: mix(warnSoft, other.warnSoft),
      sunSoft: mix(sunSoft, other.sunSoft),
      shadow: mix(shadow, other.shadow),
    );
  }
}
