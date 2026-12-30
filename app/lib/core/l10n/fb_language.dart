import 'dart:ui';

import 'package:characters/characters.dart';

/// The languages of the product, in the order they are offered.
enum FbLanguage {
  tr('Türkçe'),
  en('English'),
  de('Deutsch'),
  es('Español'),
  fr('Français'),
  pt('Português'),
  ar('العربية');

  const FbLanguage(this.nativeName);

  /// The name in the language itself. It is never translated.
  final String nativeName;

  String get code => name;
  Locale get locale => Locale(name);
  bool get isRtl => this == ar;

  static FbLanguage? fromCode(String? code) {
    for (final language in values) {
      if (language.name == code) return language;
    }
    return null;
  }

  static FbLanguage fromLocale(Locale locale) =>
      fromCode(locale.languageCode) ?? en;

  /// The first language of the phone that we speak, otherwise English.
  static FbLanguage ofDevice(List<Locale> preferred) {
    for (final locale in preferred) {
      final language = fromCode(locale.languageCode);
      if (language != null) return language;
    }
    return en;
  }

  /// Makes the first letter a capital, with the Turkish i done right.
  String sentence(String text) {
    if (text.isEmpty) return text;
    final first = text.characters.first;
    return upper(first) + text.substring(first.length);
  }

  String upper(String text) => this == tr
      ? text.replaceAll('i', 'İ').replaceAll('ı', 'I').toUpperCase()
      : text.toUpperCase();
}
