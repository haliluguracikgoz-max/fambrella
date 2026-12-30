import 'dart:convert';

import '../features/settings/settings_samples.dart';
import '../support/app.dart';

void main() {
  shotGroup('menu', columns: 6);

  shotScreen(
    'menu',
    'menu',
    Links.menu,
    looks: const [...Look.all, Look.trLarge],
    prepare: (app) => _draw(app, menuAsDrawn()),
  );
  shotScreen(
    'menu',
    'menu-without-health',
    Links.menu,
    looks: const [Look.tr],
    prepare: (app) => _draw(app, menuAsDrawn(health: false)),
  );
  shotScreen(
    'menu',
    'menu-many',
    Links.menu,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) {
      _draw(app, menuAsDrawn(seenBy: 10));
      app.server.answer('GET $familyPath', largeFamilyJson());
    },
  );
  shotScreen(
    'menu',
    'menu-several',
    Links.menu,
    looks: const [Look.tr, Look.trHuge, Look.ar],
    prepare: (app) {
      _draw(app, menuAsDrawn());
      _twoFamilies(app);
    },
  );
  shotScreen(
    'menu',
    'families',
    Links.menu,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) {
      _draw(app, menuAsDrawn());
      _twoFamilies(app);
    },
    act: (tester, app) =>
        tester.tap(find.textContaining(familyName, findRichText: true)),
  );
  shotScreen(
    'menu',
    'menu-alone',
    Links.menu,
    looks: const [Look.tr],
    prepare: (app) {
      _draw(app, menuAsDrawn());
      app.server.answer('GET $familyPath', familyJson(who: ['ayse']));
    },
  );
  // What the features register today.
  shotScreen('menu', 'menu-today', Links.menu, looks: const [Look.tr]);
}

void _draw(TestApp app, List<MenuEntry> rows) => app.replace.add(
  featureModulesProvider.overrideWithValue(modulesWithMenu(rows)),
);

void _twoFamilies(TestApp app) {
  final memberships = [
    membershipJson(),
    {
      'family': {'id': 'parents', 'name': 'Annemler', 'plan': 'free'},
      'memberId': 'ayse-2',
      'role': 'admin',
    },
  ];
  app.settings.set('user.memberships', jsonEncode(listToJson(memberships)));
  app.server.answer('GET /me', {
    'user': userJson(),
    'memberships': memberships,
  });
}
