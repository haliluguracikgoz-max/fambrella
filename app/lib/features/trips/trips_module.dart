import 'package:fambrella/features/trips/ui/trip_screen.dart';
import 'package:fambrella/features/trips/ui/trips_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "I am on my way": who follows, and when somebody should arrive.
final tripsModule = FeatureModule(
  name: 'trips',
  routes: [
    GoRoute(path: '/trips', builder: (_, _) => const TripsScreen()),
    GoRoute(
      path: '/trips/:id',
      builder: (_, state) => TripScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 40,
      icon: FbIcons.path,
      label: (l) => l.tripsTitle,
      path: '/trips',
    ),
  ],
);
