import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/modules/modules.dart';

extension LicenceWords on Licence {
  /// "30 Aralık 2027 günü yenilenir". Null while there is no date to name.
  String? nextIn(L10n l10n, FbFormat format) => switch (comingEnd) {
    null => null,
    final end when renews => l10n.licenceActiveLine(date: format.fullDate(end)),
    final end => l10n.licenceEndsLine(date: format.fullDate(end)),
  };

  /// Why Fambrella is off.
  String overIn(L10n l10n, FbFormat format) => switch (until) {
    null => l10n.licenceNeeded,
    final end when store == null => l10n.licenceTrialOver(
      date: format.date(end),
    ),
    final end => l10n.licenceYearOver(date: format.date(end)),
  };
}

extension ShopWords on ShopError {
  String text(L10n l10n) => switch (problem) {
    ShopProblem.offline => l10n.coreOfflineTitle,
    ShopProblem.noStore => l10n.licenceNoStore,
    ShopProblem.silent => l10n.licenceSilent,
  };
}
