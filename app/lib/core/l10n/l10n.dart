import 'package:fambrella/core/l10n/fb_format.dart';
import 'package:fambrella/core/l10n/fb_language.dart';
import 'package:fambrella/generated_l10n/l10n.dart';
import 'package:flutter/widgets.dart';

export 'package:fambrella/core/l10n/digits.dart';
export 'package:fambrella/core/l10n/direction.dart';
export 'package:fambrella/core/l10n/fb_format.dart';
export 'package:fambrella/core/l10n/fb_language.dart';
export 'package:fambrella/core/l10n/phone_number.dart';
export 'package:fambrella/generated_l10n/l10n.dart' show L10n;

extension FbL10nContext on BuildContext {
  /// The texts of `l10n/*.arb` in the current language: `context.l10n.medsTitle`.
  L10n get l10n => L10n.of(this);

  FbLanguage get language =>
      FbLanguage.fromLocale(Localizations.localeOf(this));

  /// Times, durations, distances, percentages and names.
  FbFormat get format => FbFormat(
    language,
    use24h: MediaQuery.alwaysUse24HourFormatOf(this),
    l10n: l10n,
  );
}
