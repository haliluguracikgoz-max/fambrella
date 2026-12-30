import 'package:fambrella/features/history/ui/history_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Where somebody has been, day by day.
final historyModule = FeatureModule(
  name: 'history',
  routes: [
    GoRoute(
      path: '/member/:id/history',
      builder: (_, state) => HistoryScreen(
        id: state.pathParameters['id']!,
        at: DateTime.tryParse(state.uri.queryParameters['at'] ?? ''),
      ),
    ),
  ],
);
