import 'package:fambrella/features/onboarding/ui/start_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Between signing in and the family map: creating or joining a family, one's own name,
/// permissions. Call `ref.read(setupDoneProvider.notifier).finish()` at the end.
final onboardingModule = FeatureModule(
  name: 'onboarding',
  routes: [GoRoute(path: Links.start, builder: (_, _) => const StartScreen())],
);
