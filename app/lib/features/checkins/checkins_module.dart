import 'package:fambrella/features/checkins/ui/checkin_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// "How are you?" and "I'm OK".
final checkinsModule = FeatureModule(
  name: 'checkins',
  routes: [
    GoRoute(
      path: '/checkins/:id',
      builder: (_, state) => CheckinScreen(id: state.pathParameters['id']!),
    ),
  ],
);
