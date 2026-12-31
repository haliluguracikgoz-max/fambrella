import 'dart:io';

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:flutter/widgets.dart';

/// How a picture is taken: language, theme, screen size and text size.
@immutable
class Look {
  const Look({
    this.language = FbLanguage.tr,
    this.dark = false,
    this.size = const Size(360, 800),
    this.textScale = 1,
    this.reduceMotion = false,
  });

  final FbLanguage language;
  final bool dark;
  final Size size;
  final double textScale;
  final bool reduceMotion;

  static const tr = Look();
  static const trDark = Look(dark: true);
  static const en = Look(language: FbLanguage.en);
  static const enDark = Look(language: FbLanguage.en, dark: true);
  static const de = Look(language: FbLanguage.de);
  static const ar = Look(language: FbLanguage.ar);
  static const arDark = Look(language: FbLanguage.ar, dark: true);
  static const trLarge = Look(textScale: 1.3);
  static const deLarge = Look(language: FbLanguage.de, textScale: 1.3);
  static const trHuge = Look(textScale: 2);
  static const deHuge = Look(language: FbLanguage.de, textScale: 2);
  static const frHuge = Look(language: FbLanguage.fr, textScale: 2);
  static const arHuge = Look(language: FbLanguage.ar, textScale: 2);

  /// What every screen has to survive, see "Definition of done".
  static const all = [tr, trDark, en, deLarge, ar, trHuge];

  /// The looks in which a picture is taken: [looks], unless somebody wants to walk through
  /// the whole app in others. `SHOT_LOOKS=de@2,fr@2 flutter test …` draws every picture in
  /// German and French at 200 %.
  static List<Look> wanted(List<Look> looks) =>
      switch (Platform.environment['SHOT_LOOKS']) {
        null || '' => looks,
        final asked => [
          for (final one in asked.split(','))
            Look(
              language: FbLanguage.values.firstWhere(
                (language) => language.code == one.split('@').first,
              ),
              textScale: double.parse(
                one.contains('@') ? one.split('@').last : '1',
              ),
            ),
        ],
      };

  Look copyWith({Size? size, double? textScale, bool? dark}) => Look(
    language: language,
    dark: dark ?? this.dark,
    size: size ?? this.size,
    textScale: textScale ?? this.textScale,
    reduceMotion: reduceMotion,
  );

  String get name => [
    language.code,
    dark ? 'dark' : 'light',
    if (textScale != 1) 'x$textScale',
    if (size != const Size(360, 800))
      '${size.width.round()}x${size.height.round()}',
  ].join('_');

  @override
  String toString() => name;
}
