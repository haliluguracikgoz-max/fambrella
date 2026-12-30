import 'package:fambrella/features/auth/ui/sign_in_screen.dart';
import 'package:fambrella/features/auth/ui/welcome_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// The welcome page and signing in with a code by e-mail. There is no other way.
final authModule = FeatureModule(
  name: 'auth',
  routes: [
    GoRoute(path: Links.welcome, builder: (_, _) => const WelcomeScreen()),
    GoRoute(path: Links.signIn, builder: (_, _) => const SignInScreen()),
  ],
);
