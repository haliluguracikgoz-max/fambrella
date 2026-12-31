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
  );
  shotScreen(
    'menu',
    'menu-many',
    Links.menu,
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => app.server.answer('GET $familyPath', largeFamilyJson()),
  );
  shotScreen(
    'menu',
    'menu-several',
    Links.menu,
    looks: const [Look.tr, Look.trHuge, Look.ar],
    prepare: _twoFamilies,
  );
  shotScreen(
    'menu',
    'families',
    Links.menu,
    looks: const [Look.tr, Look.trDark],
    prepare: _twoFamilies,
    act: (tester, app) =>
        tester.tap(find.textContaining(familyName, findRichText: true)),
  );
  shotScreen(
    'menu',
    'menu-alone',
    Links.menu,
    looks: const [Look.tr],
    prepare: (app) => app.server
      ..answer('GET $familyPath', familyJson(who: ['ayse']))
      ..answer('GET $familyPath/shares', sharesJson(who: ['ayse'])),
  );
}

void _twoFamilies(TestApp app) {
  final memberships = [
    membershipJson(),
    {
      'family': {'id': 'parents', 'name': 'Annemler'},
      'memberId': 'ayse-2',
      'role': 'admin',
    },
  ];
  app.settings.set('user.memberships', jsonEncode(listToJson(memberships)));
  app.server.answer('GET /me', {
    'silentSosFrom': null,
    'user': userJson(),
    'memberships': memberships,
    'licence': licenceJson(),
  });
}
