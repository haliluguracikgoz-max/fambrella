import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/features/auth/ui/address_screen.dart';
import 'package:fambrella/features/auth/ui/code_screen.dart';
import 'package:fambrella/features/auth/ui/welcome_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// The welcome page and signing in with a code by e-mail. There is no other way.
final authModule = FeatureModule(
  name: 'auth',
  routes: [
    GoRoute(
      path: Links.welcome,
      pageBuilder: (_, state) =>
          fbStepPage(state, const WelcomeScreen(), hasUmbrella: true),
    ),
    GoRoute(
      path: Links.signIn,
      pageBuilder: (_, state) => fbStepPage(state, const AddressScreen()),
    ),
    GoRoute(
      path: CodeScreen.path,
      // Without a code underway there is nothing to enter.
      redirect: (context, _) =>
          ProviderScope.containerOf(context).read(sentCodeProvider) == null
          ? Links.signIn
          : null,
      pageBuilder: (_, state) => fbStepPage(state, const CodeScreen()),
    ),
  ],
);
