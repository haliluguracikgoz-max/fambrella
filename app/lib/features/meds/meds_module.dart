import 'package:fambrella/features/meds/ui/med_screen.dart';
import 'package:fambrella/features/meds/ui/meds_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Medicines, doses and stock.
final medsModule = FeatureModule(
  name: 'meds',
  routes: [
    GoRoute(path: '/meds', builder: (_, _) => const MedsScreen()),
    GoRoute(
      path: '/meds/:id',
      builder: (_, state) => MedScreen(id: state.pathParameters['id']!),
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.daily,
      order: 10,
      icon: FbIcons.pill,
      label: (l) => l.medsTitle,
      path: '/meds',
    ),
  ],
);
