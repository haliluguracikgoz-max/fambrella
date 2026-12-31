import 'dart:async';

import 'package:fambrella/features/settings/data/settings_pages.dart';
import 'package:fambrella/features/settings/data/sign_ins.dart';
import 'package:fambrella/features/settings/ui/about_page.dart';
import 'package:fambrella/features/settings/ui/delete_page.dart';
import 'package:fambrella/features/settings/ui/devices_page.dart';
import 'package:fambrella/features/settings/ui/help_page.dart';
import 'package:fambrella/features/settings/ui/licences_page.dart';
import 'package:fambrella/features/settings/ui/me_page.dart';
import 'package:fambrella/features/settings/ui/notifications_page.dart';
import 'package:fambrella/features/settings/ui/privacy_page.dart';
import 'package:fambrella/features/settings/ui/settings_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Myself, language and appearance, what I want to hear about, where I am signed in, my
/// data, and the app itself.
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
    GoRoute(path: SettingsPages.delete, builder: (_, _) => const DeletePage()),
    GoRoute(path: Links.devices, builder: (_, _) => const DevicesPage()),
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
  // Until they have said "Bendim" or have signed it out, also weeks later.
  homeBanners: (ref) {
    final device = ref.watch(newSignInProvider);
    return [
      if (device != null)
        HomeBanner(
          id: 'settings.signIn',
          priority: HomeBannerPriority.protection,
          at: device.signedInAt,
          builder: (context) => FbBanner(
            tone: FbTone.warn,
            icon: device.icon,
            title: context.l10n.settingsNewSignIn(device: device.name(context)),
            message: context.l10n.settingsNewSignInAsk,
            floating: true,
            onTap: () => unawaited(context.push(Links.devices)),
          ),
        ),
    ];
  },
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
