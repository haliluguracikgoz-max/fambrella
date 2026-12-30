import 'dart:async';

import 'package:fambrella/features/simple/ui/simple_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// The big-button interface. The tiles come from other features.
final simpleModule = FeatureModule(
  name: 'simple',
  routes: [
    GoRoute(path: Links.simple, builder: (_, _) => const SimpleScreen()),
  ],
  simpleTiles: [
    SimpleTile(
      order: 90,
      icon: FbIconsFill.siren,
      label: (l) => l.simpleHelp,
      isEmergency: true,
      onPressed: (context, ref) => unawaited(startSos(context, ref)),
    ),
  ],
);
