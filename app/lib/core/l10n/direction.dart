import 'dart:ui';

final _letter = RegExp(r'\p{L}', unicode: true);
final _rightToLeft = RegExp('[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]');

/// What somebody typed runs the way its first letter does, whatever the language of the
/// app is, and is cut at its own end. Without letters it runs like everything [around]
/// it.
TextDirection directionOf(String text, TextDirection around) =>
    switch (_letter.firstMatch(text)?[0]) {
      null => around,
      final letter when _rightToLeft.hasMatch(letter) => TextDirection.rtl,
      _ => TextDirection.ltr,
    };
