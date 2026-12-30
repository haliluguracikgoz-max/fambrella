import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/ui/licence_page.dart';
import 'package:fambrella/modules/modules.dart';

/// Seven free days, then a year at a time: what it costs, buying it, how long it lasts.
/// The row that leads here is in the settings.
final licenceModule = FeatureModule(
  name: 'licence',
  routes: [
    GoRoute(path: Links.licence, builder: (_, _) => const LicencePage()),
  ],
  // The other features do not wait for the store.
  onStart: (ref) async =>
      unawaited(ref.read(purchaseProvider.notifier).follow()),
);
