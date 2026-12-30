import 'package:fambrella/features/sos/ui/rest_screen.dart';
import 'package:fambrella/features/sos/ui/silent_screen.dart';
import 'package:fambrella/features/sos/ui/sos_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// An emergency: starting it, following it, ending it.
final sosModule = FeatureModule(
  name: 'sos',
  tab: FeatureTab(
    tab: FbTab.sos,
    route: GoRoute(
      path: Links.emergency,
      builder: (_, _) => const RestScreen(),
    ),
  ),
  routes: [
    GoRoute(
      path: '/sos/:id',
      builder: (_, state) => SosScreen(id: state.pathParameters['id']!),
    ),
    GoRoute(path: silentPath, builder: (_, _) => const SilentScreen()),
  ],
);
