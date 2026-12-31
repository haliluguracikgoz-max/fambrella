import 'dart:convert';

import 'package:fambrella/app/feature_modules.dart';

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
  app.server
    ..on('GET /me/devices', (_) => listToJson(all))
    ..on('DELETE /me/devices', (_) {
      all = [
        for (final device in all)
          if (device['current'] == true) device,
      ];
      return null;
    });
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

/// A server that says [licence] about whoever is signed in.
void setLicence(TestApp app, Json licence, {String me = 'ayse'}) => app.server
  ..answer('GET /me', {
    'user': userJson(id: me),
    'memberships': [membershipJson(me: me)],
    'licence': licence,
  })
  ..answer('GET /me/licence', licence);

/// All features, but with these rows in the menu.
List<FeatureModule> modulesWithMenu(List<MenuEntry> rows) => [
  for (final module in featureModules)
    FeatureModule(
      name: module.name,
      routes: module.routes,
      tab: module.tab,
      menu: module.name == 'settings' ? rows : const [],
    ),
];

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
