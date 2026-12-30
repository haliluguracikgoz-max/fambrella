import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/ui/about_page.dart';
import 'package:fambrella/features/settings/ui/help_page.dart';
import 'package:fambrella/features/settings/ui/licences_page.dart';
import 'package:fambrella/features/settings/ui/me_page.dart';
import 'package:fambrella/features/settings/ui/notifications_page.dart';
import 'package:fambrella/features/settings/ui/privacy_page.dart';
import 'package:fambrella/features/settings/ui/settings_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Myself, language and appearance, what I want to hear about, and the app itself.
final settingsModule = FeatureModule(
  name: 'settings',
  routes: [
    GoRoute(path: Links.settings, builder: (_, _) => const SettingsScreen()),
    GoRoute(path: SettingsPages.me, builder: (_, _) => const MePage()),
    GoRoute(
      path: SettingsPages.notifications,
      builder: (_, _) => const NotificationsPage(),
    ),
    GoRoute(
      path: SettingsPages.privacy,
      builder: (_, _) => const PrivacyPage(),
    ),
    GoRoute(path: SettingsPages.about, builder: (_, _) => const AboutPage()),
    GoRoute(path: SettingsPages.help, builder: (_, _) => const HelpPage()),
    GoRoute(
      path: SettingsPages.licences,
      builder: (_, _) => const LicencesPage(),
      routes: [
        GoRoute(
          path: ':package',
          builder: (_, state) => LicencePage(state.pathParameters['package']!),
        ),
      ],
    ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.app,
      order: 10,
      icon: FbIcons.gearSix,
      label: (l) => l.settingsTitle,
      path: Links.settings,
    ),
    MenuEntry(
      group: MenuGroup.app,
      order: 30,
      icon: FbIcons.question,
      label: (l) => l.settingsHelp,
      path: SettingsPages.help,
    ),
  ],
);
