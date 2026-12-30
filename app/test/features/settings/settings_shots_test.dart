import '../../support/app.dart';
import 'settings_samples.dart';

void main() {
  shotGroup('settings', columns: 6);

  shotScreen('settings', 'settings', Links.settings);
  shotScreen(
    'settings',
    'settings-no-family',
    Links.settings,
    looks: const [Look.tr],
    prepare: withoutFamily,
  );
  shotScreen('settings', 'me', '/settings/me');
  shotScreen(
    'settings',
    'name',
    '/settings/me',
    looks: const [Look.tr, Look.trDark, Look.deLarge, Look.ar],
    act: (tester, app) => tester.tap(find.text('Ayşe', findRichText: true)),
  );
  shotScreen(
    'settings',
    'language',
    Links.settings,
    act: (tester, app) => tester.tap(find.text(app.l10n.settingsLanguage)),
  );
  shotScreen(
    'settings',
    'theme',
    Links.settings,
    looks: const [Look.tr, Look.trDark, Look.ar],
    act: (tester, app) => tester.tap(find.text(app.l10n.settingsTheme)),
  );
  shotScreen(
    'settings',
    'notifications',
    '/settings/notifications',
    prepare: (app) => keepNotify(app, off: {'lists'}),
  );
  shotScreen(
    'settings',
    'notifications-blocked',
    '/settings/notifications',
    looks: const [Look.tr, Look.trDark, Look.deLarge],
    prepare: (app) {
      keepNotify(app);
      app.phone.core.guards[Guard.notifications] = GuardState.missing;
    },
  );
  shotScreen(
    'settings',
    'notifications-offline',
    '/settings/notifications',
    looks: const [Look.tr],
    prepare: (app) => app.setOnline(false),
  );
  shotScreen('settings', 'help', '/settings/help');
  shotScreen('settings', 'about', '/settings/about');
  shotScreen('settings', 'privacy', '/settings/privacy');
}
