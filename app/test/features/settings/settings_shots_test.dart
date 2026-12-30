import 'package:flutter/material.dart';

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
    act: (tester, app) =>
        tester.tap(find.textContaining('Ayşe', findRichText: true)),
  );
  shotScreen(
    'settings',
    'phone',
    '/settings/me',
    looks: const [Look.tr, Look.trDark, Look.deLarge, Look.ar],
    act: (tester, app) async {
      await tester.tap(find.byIcon(FbIcons.phone));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '0555 000 00 09');
    },
  );
  shotScreen(
    'settings',
    'me-new',
    '/settings/me',
    looks: const [Look.tr],
    prepare: (app) => app.server
      ..answer('GET /me', {
        'user': {...userJson(), 'phone': null},
        'memberships': [membershipJson()],
      })
      ..answer(
        'GET $familyPath',
        familyJson(
          change: {
            'ayse': {'phone': null},
          },
        ),
      ),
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
  shotScreen(
    'settings',
    'devices',
    Links.devices,
    prepare: (app) => keepDevices(app, newSignInJson),
  );
  shotScreen(
    'settings',
    'devices-out',
    Links.devices,
    looks: const [Look.tr, Look.trDark, Look.deLarge],
    prepare: (app) => keepDevices(app, newSignInJson),
    act: (tester, app) => tester.tap(find.text(app.l10n.settingsSignItOut)),
  );
  shotScreen(
    'settings',
    'devices-one',
    Links.devices,
    looks: const [Look.tr, Look.trHuge],
  );
  shotScreen(
    'settings',
    'device',
    Links.devices,
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: (app) => keepDevices(app, [
      deviceJson('mine', model: 'Galaxy S24', current: true, main: true),
      deviceJson(
        'tablet',
        kind: 'tablet',
        model: 'Galaxy Tab S9',
        seen: const Duration(hours: 2),
      ),
    ]),
    act: (tester, app) => tester.tap(find.textContaining('Galaxy Tab S9')),
  );
  shotScreen('settings', 'delete', '/settings/delete');
  shotScreen(
    'settings',
    'delete-ready',
    '/settings/delete',
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: (app) =>
        app.server.answer('GET $familyPath', familyWithPlusJson()),
    act: (tester, app) =>
        tester.enterText(find.byType(TextField), app.l10n.settingsDeleteWord),
  );
  shotScreen(
    'settings',
    'delete-unsure',
    '/settings/delete',
    looks: const [Look.tr, Look.deLarge],
    prepare: (app) =>
        app.server.on('DELETE /me', (_) => throw const LostAnswer()),
    act: (tester, app) async {
      await tester.enterText(
        find.byType(TextField),
        app.l10n.settingsDeleteWord,
      );
      await tester.pump();
      await tester.tap(find.text(app.l10n.settingsDelete));
    },
  );
}
