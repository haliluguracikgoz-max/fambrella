import 'dart:async';

import 'package:flutter/material.dart';

import '../../support/app.dart';
import '../family/family_samples.dart';
import '../history/days.dart';
import '../sharing/shares.dart';
import 'family_days.dart';

void main() {
  shotGroup('home', columns: 6);

  void homeShot(
    String name, {
    String? lit,
    List<Look> looks = Look.all,
    void Function(TestApp app)? prepare,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
  }) => shotScreen(
    'home',
    name,
    Links.home,
    looks: looks,
    prepare: (app) {
      teachToday(app);
      prepare?.call(app);
    },
    act: (tester, app) async {
      if (lit != null) {
        app.read(litMemberProvider.notifier).light(lit);
        await tester.settle();
      }
      await act?.call(tester, app);
    },
  );

  const few = [Look.tr, Look.trDark, Look.en];

  /// The longest words in very large text, for the buttons that have to stay in sight.
  const deHuge = Look(language: FbLanguage.de, textScale: 2);

  // Everybody

  homeShot('everybody');

  homeShot(
    'everybody_pulled',
    looks: const [Look.tr, Look.trHuge],
    act: (tester, app) async {
      await tester.drag(
        find.text('Zeynep okulda').first,
        const Offset(0, -400),
      );
    },
  );

  void allTwelve(TestApp app) {
    teachPhones(app, const {}, who: largeFamily);
    app.server
      ..answer('GET $familyPath/locations', locationsJson(who: largeFamily))
      ..answer('GET $familyPath/shares', sharesJson(who: largeFamily));
  }

  homeShot(
    'many',
    looks: const [Look.tr, Look.trDark, Look.trLarge, Look.trHuge],
    prepare: allTwelve,
  );
  homeShot(
    'long_name',
    lit: 'uroma',
    looks: const [Look.tr, Look.trLarge, Look.trHuge],
    prepare: allTwelve,
  );

  homeShot(
    'two',
    looks: few,
    prepare: (app) {
      teachPhones(app, const {}, who: ['ayse', 'mehmet']);
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(who: ['ayse', 'mehmet']),
      );
    },
  );

  homeShot(
    'abroad',
    looks: few,
    prepare: (app) => app.server.answer(
      'GET $familyPath/locations',
      locationsWith({'mehmet': const GeoPoint(52.52, 13.405)}),
    ),
  );

  homeShot(
    'invited',
    looks: const [Look.tr, Look.trDark, Look.ar],
    prepare: (app) => teachPhones(
      app,
      const {},
      who: ['ayse', 'mehmet'],
      invited: [invitedJson('Elif')],
    ),
  );

  // Somebody

  homeShot('person', lit: 'zeynep');
  homeShot('moving', lit: 'mehmet', looks: few);
  homeShot(
    'person_pulled',
    lit: 'mehmet',
    looks: const [Look.tr, Look.trHuge],
    act: (tester, app) async {
      await tester.drag(find.text('Mehmet yolda').first, const Offset(0, -400));
    },
  );
  homeShot(
    'person_low',
    lit: 'zeynep',
    looks: few,
    act: (tester, app) async {
      await tester.drag(
        find
            .text(
              app.look.language == FbLanguage.tr
                  ? 'Zeynep okulda'
                  : 'Zeynep is at school',
            )
            .first,
        const Offset(0, 300),
      );
    },
  );
  homeShot('unreachable', lit: 'kemal', looks: few);
  homeShot(
    'low_battery',
    lit: 'can',
    looks: few,
    prepare: (app) => teachDays(app, 'can', [emptyDay(todayDay)]),
  );
  homeShot(
    'approximate',
    lit: 'zeynep',
    prepare: (app) => app.server.answer(
      'GET $familyPath/locations',
      locationsJson(approximate: {'zeynep': 1500}),
    ),
  );
  homeShot(
    'hidden',
    lit: 'zeynep',
    looks: few,
    prepare: (app) => app.server.answer(
      'GET $familyPath/locations',
      locationsJson(hidden: {'zeynep': 'them'}),
    ),
  );
  homeShot(
    'hidden_by_me',
    lit: 'zeynep',
    looks: const [...Look.all, Look.arHuge, deHuge],
    prepare: (app) {
      teachShares(
        app,
        mine: {'zeynep': shareJson('precise', temp: 'off', until: today(20))},
      );
      app.server.answer(
        'GET $familyPath/locations',
        locationsJson(hidden: {'zeynep': 'me'}),
      );
    },
  );
  homeShot(
    'protection_off_theirs',
    lit: 'zeynep',
    prepare: (app) => teachPhones(app, {
      'zeynep': presenceJson(
        'paused',
        seen: const Duration(hours: 1, minutes: 2),
      ),
    }),
  );
  homeShot(
    'app_off_theirs',
    lit: 'kemal',
    prepare: (app) => teachPhones(app, {
      'kemal': presenceJson('paused', seen: const Duration(days: 2), off: true),
    }),
  );
  homeShot(
    'app_off_theirs_closed',
    lit: 'kemal',
    looks: few,
    prepare: (app) {
      app.server.answer('GET /me', {
        'silentSosFrom': null,
        'user': userJson(),
        'memberships': [membershipJson()],
        'licence': licenceJson(state: 'active', alarmsWhenOff: false),
      });
      teachPhones(app, {
        'kemal': presenceJson(
          'paused',
          seen: const Duration(days: 2),
          off: true,
        ),
      });
    },
  );
  homeShot(
    'emergency',
    lit: 'zeynep',
    looks: few,
    prepare: (app) => teachPhones(app, {'zeynep': presenceJson('sos')}),
  );
  homeShot(
    'by_hand',
    lit: 'zeynep',
    looks: const [Look.tr, Look.trDark, Look.ar],
    act: (tester, app) =>
        tester.dragFrom(const Offset(180, 260), const Offset(50, 60)),
  );

  // Me

  homeShot('me', lit: 'ayse');
  homeShot('protection_off', prepare: (app) => app.phone.core.pause());

  void onlyMe(
    TestApp app, {
    List<Json> invited = const [],
    List<Json> invites = const [],
  }) {
    teachPhones(app, const {}, who: ['ayse'], invited: invited);
    app.server
      ..answer('GET $familyPath/locations', locationsJson(who: ['ayse']))
      ..answer('GET $invitesPath', listToJson(invites));
  }

  homeShot(
    'alone',
    looks: const [...Look.all, Look.arHuge, deHuge],
    prepare: onlyMe,
  );
  homeShot(
    'alone_invited',
    looks: const [...Look.all, deHuge],
    prepare: (app) => onlyMe(app, invited: [invitedJson('Mehmet')]),
  );
  homeShot(
    'alone_invited_two',
    looks: const [Look.tr, Look.en, Look.trHuge],
    prepare: (app) =>
        onlyMe(app, invited: [invitedJson('Mehmet'), invitedJson('Nermin')]),
  );
  homeShot(
    'alone_invited_nameless',
    looks: const [Look.tr, Look.en],
    prepare: (app) => onlyMe(app, invites: [inviteJson()]),
  );

  // When something is missing

  homeShot(
    'offline',
    looks: few,
    act: (tester, app) async => app.setOnline(false),
  );
  homeShot(
    'loading',
    looks: const [Look.tr, Look.trDark],
    prepare: (app) =>
        app.server.on('GET $familyPath', (_) => Completer<Object?>().future),
  );
  homeShot(
    'error',
    looks: few,
    prepare: (app) => app.server.on(
      'GET $familyPath',
      (_) => throw FakeError(
        500,
        'internal',
        message: app.look.language == FbLanguage.tr
            ? 'Bizde bir şey ters gitti.'
            : 'Something went wrong on our side.',
      ),
    ),
  );
  homeShot(
    'no_map',
    looks: const [Look.tr, Look.trDark],
    prepare: (app) => app.replace.add(
      mapBuilderProvider.overrideWithValue((setup) {
        setup.controller?.hasFailed.value = true;
        return const ColoredBox(color: Color(0xFFE4DED2));
      }),
    ),
  );
}
