import 'package:flutter/widgets.dart';

/// Distances. Everything sits on a 4 px grid.
abstract final class FbSpace {
  static const x1 = 4.0;
  static const x2 = 8.0;

  /// Between related items.
  static const item = 12.0;
  static const x4 = 16.0;

  /// Screen margin.
  static const margin = 20.0;
  static const x6 = 24.0;

  /// Between groups.
  static const group = 32.0;

  static const page = EdgeInsetsDirectional.symmetric(horizontal: margin);
}

abstract final class FbRadius {
  /// Fields and chips.
  static const field = 12.0;
  static const button = 16.0;
  static const card = 20.0;
  static const sheet = 28.0;

  static const fieldAll = BorderRadius.all(Radius.circular(field));
  static const buttonAll = BorderRadius.all(Radius.circular(button));
  static const cardAll = BorderRadius.all(Radius.circular(card));
  static const sheetTop = BorderRadius.vertical(top: Radius.circular(sheet));
}

abstract final class FbSize {
  /// Smallest thing a finger has to hit, 72 in the big-button mode.
  static const touch = 48.0;
  static const touchSimple = 72.0;
  static const button = 56.0;

  /// Answers below a full-screen alert.
  static const tallButton = 72.0;
  static const icon = 24.0;
  static const hairline = 1.0;
}

abstract final class FbMotion {
  /// Everything that fades or slides.
  static const fast = Duration(milliseconds: 200);
  static const ease = Curves.easeOut;

  /// The umbrella turning to the lit panel.
  static const turn = Duration(milliseconds: 350);

  /// The umbrella opening at launch.
  static const open = Duration(milliseconds: 600);

  /// The lit panel lowering: one soft overshoot, settled in about half a second.
  static const spring = SpringDescription(mass: 1, stiffness: 220, damping: 20);
}
