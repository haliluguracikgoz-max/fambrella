import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What one counts of a medicine.
enum AmountKind {
  tablet(hasHalves: true),
  capsule,
  drop,
  millilitre,
  spoon(hasHalves: true),
  puff,
  unit,
  injection;

  const AmountKind({this.hasHalves = false});

  /// Half a tablet is common, half a capsule is not.
  final bool hasHalves;

  String text(FbFormat format, double n) {
    final l10n = format.l10n;
    final amount = _count(format, n);
    // "½ tablet", "1½ tablets"
    final count = n <= 1 ? 1 : n.ceil();
    return switch (this) {
      tablet => l10n.medsTablet(n: count, amount: amount),
      capsule => l10n.medsCapsule(n: count, amount: amount),
      drop => l10n.medsDrop(n: count, amount: amount),
      millilitre => l10n.medsMillilitre(n: count, amount: amount),
      spoon => l10n.medsSpoon(n: count, amount: amount),
      puff => l10n.medsPuff(n: count, amount: amount),
      unit => l10n.medsUnit(n: count, amount: amount),
      injection => l10n.medsInjection(n: count, amount: amount),
    };
  }

  /// The word alone, as it stands behind [n]: "tablet", "tablets".
  String word(FbFormat format, double n) =>
      text(format, n).replaceFirst(_count(format, n), '').trim();

  String _count(FbFormat format, double n) =>
      hasHalves ? _withFractions(format, n) : format.number(n);
}

const _signs = [(0.25, '¼'), (0.5, '½'), (0.75, '¾')];

String _withFractions(FbFormat format, double n) {
  final whole = n.truncate();
  for (final (part, sign) in _signs) {
    if (n - whole == part) return whole == 0 ? sign : '$whole$sign';
  }
  return format.number(n);
}

/// "1 kapsül": how many, and of what. The server keeps it as the words that everybody
/// reads; to count a box and to change it again we take them apart.
@immutable
class Amount {
  const Amount(this.n, AmountKind this.kind) : unit = '';

  /// Of something we have no word for: "2 poşet".
  const Amount.other(this.n, this.unit) : kind = null;

  /// Reads what this app has written, in whichever language it was.
  factory Amount.parse(String text) {
    final match = _parts.firstMatch(text.trim())!;
    final digits = match.group(1);
    final sign = match.group(2);
    final rest = match.group(3)!.trim();
    // "bir tablet" is one of something that we have no word for.
    if (digits == null && sign == null) return Amount.other(1, rest);
    var n = double.parse((digits ?? '0').replaceAll(',', '.'));
    for (final (part, other) in _signs) {
      if (other == sign) n += part;
    }
    for (final language in FbLanguage.values) {
      final format = FbFormat(language);
      for (final kind in AmountKind.values) {
        if (kind.word(format, n) == rest) return Amount(n, kind);
      }
    }
    return Amount.other(n, rest);
  }

  static final _parts = RegExp(
    r'^(\d+(?:[.,]\d+)?)?\s*([¼½¾])?\s*(.*)$',
    dotAll: true,
  );

  final double n;
  final AmountKind? kind;
  final String unit;

  Amount withCount(double n) => switch (kind) {
    final kind? => Amount(n, kind),
    null => Amount.other(n, unit),
  };

  String text(FbFormat format) =>
      kind?.text(format, n) ?? '${format.number(n)} $unit'.trim();

  /// Without the number: "tablet", "poşet".
  String word(FbFormat format) => kind?.word(format, n) ?? unit;

  @override
  bool operator ==(Object other) =>
      other is Amount &&
      other.n == n &&
      other.kind == kind &&
      other.unit == unit;

  @override
  int get hashCode => Object.hash(n, kind, unit);
}
