import 'package:fambrella/modules/modules.dart';

extension HealthWords on FbFormat {
  /// "A+" as doctors write it: "A Rh+". Turkish and German have a zero where the others
  /// have the letter O.
  String bloodGroup(String type) {
    final letters = type.substring(0, type.length - 1);
    final sign = type.endsWith('+') ? '+' : '\u2212';
    final hasZero = language == FbLanguage.tr || language == FbLanguage.de;
    return isolate(
      '${letters == '0' && !hasZero ? 'O' : letters}\u00A0Rh$sign',
    );
  }

  /// "Penicillin, bee stings". Each keeps its own direction.
  String things(Iterable<String> things) =>
      things.map(isolate).join(language.isRtl ? '، ' : ', ');
}
