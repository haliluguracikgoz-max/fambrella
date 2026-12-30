import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/modules/modules.dart';

extension LicenceWords on Licence {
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
