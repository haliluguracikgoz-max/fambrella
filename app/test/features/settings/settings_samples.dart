import 'dart:convert';

import 'package:fambrella/app/feature_modules.dart';
import 'package:flutter/widgets.dart';

import '../../support/app.dart';

const notifyPath = '$familyPath/notification-prefs';

/// The answer to `GET …/notification-prefs`: everything comes except [off].
Json notifyJson({Set<String> off = const {}}) => {
  for (final kind in const [
    'arrivals',
    'battery',
    'moods',
    'chat',
    'calendar',
    'lists',
    'meds',
    'family',
  ])
    kind: !off.contains(kind),
};

/// A server that keeps what the app changes about the person, as the real one does.
void keepMe(TestApp app, {String me = 'ayse'}) {
  final user = userJson(id: me);
  app.server
    ..on(
      'GET /me',
      (_) => {
        'user': user,
        'memberships': [membershipJson(me: me)],
      },
    )
    ..on('PATCH /me', (request) {
      final changes = request.body! as Json;
      // What I say about my number counts in all my families.
      if (changes.containsKey('phone')) {
        app.server.answer(
          'GET $familyPath',
          familyJson(
            me: me,
            change: {
              me: {'phone': changes['phone']},
            },
          ),
        );
      }
      return user..addAll(changes);
    });
}

/// The same for the kinds of notifications.
void keepNotify(TestApp app, {Set<String> off = const {}}) {
  final prefs = notifyJson(off: off);
  app.server
    ..on('GET $notifyPath', (_) => prefs)
    ..on('PUT $notifyPath', (request) => prefs..addAll(request.body! as Json));
}

/// Somebody who has an account and no family.
TestApp withoutFamily(TestApp app) {
  app.settings.set('user.memberships', jsonEncode(listToJson(const [])));
  app.server.answer('GET /me', {'user': userJson(), 'memberships': <Json>[]});
  return app;
}

/// Somebody has just signed in on another phone, as in `family/devices`.
final newSignInJson = [
  deviceJson(
    'new',
    model: 'Pixel 9',
    signedIn: const Duration(minutes: 3),
    main: true,
  ),
  deviceJson('mine', model: 'Galaxy S24', current: true),
];

/// One device of `GET /me/devices`.
Json deviceJson(
  String id, {
  String model = 'Pixel 9',
  String kind = 'phone',
  Duration signedIn = const Duration(days: 200),
  Duration seen = const Duration(minutes: 1),
  bool current = false,
  bool main = false,
}) => {
  'id': id,
  'kind': kind,
  'platform': 'android',
  'model': model,
  'appVersion': '1.0.0',
  'signedInAt': ago(signedIn),
  'lastSeenAt': ago(seen),
  'current': current,
  'main': main,
};

/// A server that signs [devices] out and changes the main one when it is asked to.
void keepDevices(TestApp app, List<Json> devices) {
  var all = devices;
  app.server.on('GET /me/devices', (_) => listToJson(all));
  for (final id in [for (final device in devices) device['id'] as String]) {
    app.server
      ..on('DELETE /me/devices/$id', (_) {
        all = [
          for (final device in all)
            if (device['id'] != id) device,
        ];
        return null;
      })
      ..on('PATCH /me/devices/$id', (_) {
        all = [
          for (final device in all) {...device, 'main': device['id'] == id},
        ];
        return all.firstWhere((device) => device['id'] == id);
      });
  }
}

/// The family of the pictures with Fambrella Plus.
Json familyWithPlusJson() => {
  ...familyJson(),
  'family': {
    'id': familyId,
    'name': familyName,
    'plan': 'plus',
    'planUntil': '2027-03-14T09:00:00.000Z',
  },
};

/// Stands in for the page of `f-family` on which a family gets a new owner.
FeatureModule handoverStandIn({required bool answer}) => FeatureModule(
  name: 'handover',
  routes: [
    GoRoute(
      path: Links.handover(':id'),
      builder: (context, state) => FbPage(
        title: 'Kime kalsın: ${state.pathParameters['id']}',
        body: FbButton('Seç', onPressed: () => context.pop(answer)),
      ),
    ),
  ],
);

/// All features, but with the rows of the menu as they are drawn. Every owner moves the
/// own row to its place; until then the page is measured against the drawing with these.
List<FeatureModule> modulesWithMenu(List<MenuEntry> rows) => [
  for (final module in featureModules)
    FeatureModule(
      name: module.name,
      routes: module.routes,
      tab: module.tab,
      menu: module.name == 'settings' ? rows : const [],
    ),
];

/// What the picture `family/menu` shows.
List<MenuEntry> menuAsDrawn({int seenBy = 4, bool health = true}) {
  MenuEntry row(
    MenuGroup group,
    int order,
    IconData icon,
    String tr,
    String en, {
    String? trValue,
    String? enValue,
    bool warns = false,
  }) => MenuEntry(
    group: group,
    order: order,
    icon: icon,
    label: (l) => l.localeName == 'tr' ? tr : en,
    path: '/menu',
    value: (context, _) => context.l10n.localeName == 'tr' ? trValue : enValue,
    warns: (_) => warns,
  );
  return [
    row(
      MenuGroup.family,
      20,
      FbIcons.mapPin,
      'Konum paylaşımı',
      'Location sharing',
      trValue: 'Seni $seenBy kişi görüyor',
      enValue: '$seenBy people see you',
    ),
    row(MenuGroup.family, 30, FbIcons.houseLine, 'Yerler', 'Places'),
    row(MenuGroup.family, 40, FbIcons.calendarBlank, 'Takvim', 'Calendar'),
    row(MenuGroup.family, 50, FbIcons.listChecks, 'Listeler', 'Lists'),
    row(
      MenuGroup.family,
      60,
      FbIcons.clockCounterClockwise,
      'Akış',
      'Activity',
    ),
    row(
      MenuGroup.safety,
      10,
      FbIcons.shieldCheck,
      'Koruma durumu',
      'Protection status',
      trValue: '2 ayar eksik',
      enValue: '2 settings missing',
      warns: true,
    ),
    row(MenuGroup.safety, 20, FbIcons.lifebuoy, 'Güvenlik', 'Safety'),
    if (health) row(MenuGroup.safety, 40, FbIcons.pill, 'İlaçlar', 'Medicines'),
    row(
      MenuGroup.safety,
      50,
      FbIcons.identificationCard,
      health ? 'Sağlık kartı' : 'Acil durum kartı',
      health ? 'Health card' : 'Emergency card',
    ),
    row(MenuGroup.app, 10, FbIcons.gearSix, 'Ayarlar', 'Settings'),
    row(MenuGroup.app, 20, FbIcons.sparkle, 'Fambrella Plus', 'Fambrella Plus'),
    row(MenuGroup.app, 30, FbIcons.question, 'Yardım', 'Help'),
  ];
}

/// Twelve people, as in `family/menu-many`.
Json largeFamilyJson() {
  final family = familyJson();
  return {
    ...family,
    'members': [
      ...family['members'] as List<Json>,
      for (final (i, name) in const [
        'Elif',
        'Kerem',
        'Defne',
        'Mert',
        'Selin',
        'Emre',
      ].indexed)
        {
          ...memberJson('elif'),
          'id': name.toLowerCase(),
          'userId': 'user-${name.toLowerCase()}',
          'displayName': name,
          'role': 'adult',
          'colorIndex': i % 8,
        },
    ],
  };
}
