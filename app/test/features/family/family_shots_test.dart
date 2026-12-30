import 'dart:async';

import 'package:flutter/material.dart' show Navigator, Scrollable;

import '../../support/app.dart';
import '../../support/protection.dart';
import 'family_samples.dart';

void main() {
  const few = [Look.tr, Look.trHuge];
  shotGroup('family');

  Future<void> press(WidgetTester tester, String words) async {
    final target = find.text(words).last;
    // In the middle, where neither the bar nor the buttons cover it.
    unawaited(Scrollable.ensureVisible(tester.element(target), alignment: 0.5));
    await tester.pump();
    await tester.tap(target);
    await tester.settle();
  }

  Future<void> more(WidgetTester tester, TestApp app) async {
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
  }

  void neighboursOfNermin(TestApp app) =>
      app.server.answer('GET ${contactsOf('nermin')}', listToJson(neighbours));

  // The family.
  shotScreen('family', 'people', Links.family, prepare: inviteSelin);
  shotScreen(
    'family',
    'people for a child',
    Links.family,
    me: 'zeynep',
    looks: few,
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(me: 'zeynep', invited: [invitedJson('Selin')]),
    ),
  );
  shotScreen(
    'family',
    'people of a large family',
    Links.family,
    looks: few,
    prepare: (app) => app.server
      ..answer('GET $familyPath', familyJson(who: largeFamily))
      ..answer('GET $invitesPath', listToJson([inviteJson()])),
  );
  shotScreen(
    'family',
    'people more',
    Links.family,
    looks: const [Look.tr, Look.enDark, Look.ar],
    prepare: inviteSelin,
    act: more,
  );
  shotScreen(
    'family',
    'people name',
    Links.family,
    looks: const [Look.tr],
    prepare: inviteSelin,
    act: (tester, app) async {
      await more(tester, app);
      await press(tester, app.l10n.familyRename);
    },
  );

  // Inviting.
  shotScreen(
    'family',
    'people app off',
    Links.family,
    looks: few,
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(change: {'kemal': appOffJson()}),
    ),
  );
  if (FbBuild.billing) {
    shotScreen(
      'family',
      'people closed',
      Links.licence,
      looks: const [Look.tr],
      prepare: closeApp,
      act: (tester, app) async {
        await goToFamily(tester, app);
        await more(tester, app);
      },
    );
  }
  shotScreen('family', 'invite who', Links.inviteSomebody);
  shotScreen(
    'family',
    'invite who minor',
    Links.inviteSomebody,
    act: (tester, app) => press(tester, app.l10n.coreRoleChild),
  );
  final invitation = Links.invitation(selin);
  shotScreen('family', 'invite', invitation, prepare: inviteSelin);
  shotScreen(
    'family',
    'invite over',
    invitation,
    looks: few,
    prepare: (app) => inviteSelin(app, left: Duration.zero, role: Role.child),
  );
  shotScreen(
    'family',
    'invite joined',
    invitation,
    looks: const [...Look.all, Look.arDark, Look.arHuge],
    prepare: inviteSelin,
    act: (tester, app) async {
      selinJoins(app);
      await tester.settle();
    },
  );
  shotScreen(
    'family',
    'invite joined two',
    invitation,
    looks: const [Look.tr, Look.enDark, Look.ar, Look.trHuge],
    prepare: inviteSelin,
    act: (tester, app) async {
      selinJoins(app, who: ['ayse']);
      await tester.settle();
    },
  );
  shotScreen(
    'family',
    'invite joined long',
    invitation,
    looks: const [Look.deLarge, Look.trHuge],
    prepare: inviteSelin,
    act: (tester, app) async {
      selinJoins(app, name: 'Maximiliane Schwarzenberger', who: largeFamily);
      await tester.settle();
    },
  );

  // A person.
  shotScreen(
    'family',
    'person',
    Links.person('nermin'),
    prepare: neighboursOfNermin,
  );
  shotScreen('family', 'person adult', Links.person('mehmet'), looks: few);
  shotScreen('family', 'person me', Links.person('ayse'), looks: few);
  shotScreen(
    'family',
    'person seen by a child',
    Links.person('nermin'),
    me: 'zeynep',
    looks: few,
  );
  shotScreen(
    'family',
    'person app off',
    Links.person('kemal'),
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(change: {'kemal': appOffJson()}),
    ),
  );
  shotScreen(
    'family',
    'person close contact off',
    Links.person('nermin'),
    looks: const [Look.tr, Look.enDark, Look.trHuge],
    prepare: (app) => closeContactsOff(app, ['ayse', 'mehmet'], ['mehmet']),
  );
  shotScreen(
    'family',
    'person close contacts all off',
    Links.person('nermin'),
    looks: const [Look.tr, Look.ar, Look.trHuge],
    prepare: (app) =>
        closeContactsOff(app, ['mehmet', 'kemal'], ['mehmet', 'kemal']),
  );
  // As much and as little as the page can have, where it is tightest.
  const tight = [
    Look.tr,
    Look.trDark,
    Look.trHuge,
    Look(language: FbLanguage.de, textScale: 2),
    Look.ar,
    Look.arHuge,
    Look(language: FbLanguage.de, textScale: 2, dark: true),
  ];
  shotScreen(
    'family',
    'person everything',
    Links.person('nermin'),
    looks: tight,
    prepare: (app) {
      neighboursOfNermin(app);
      app.server
        ..answer(
          'GET $familyPath',
          familyJson(
            who: largeFamily,
            change: {
              'nermin': {
                'displayName': 'Nermin Karaosmanoğlu',
                'relation': 'Babaanne',
                'simpleMode': true,
                'closeContactIds': [
                  for (final id in largeFamily)
                    if (id != 'nermin') id,
                ],
              },
              'mehmet': appOffJson(),
            },
          ),
        )
        ..answer(
          'GET $familyPath/members/nermin/protection',
          protectionJson(guards: {'battery': 'missing', 'sms': 'missing'}),
        );
    },
  );
  shotScreen(
    'family',
    'person off everything',
    Links.person('nermin'),
    looks: tight,
    prepare: (app) {
      neighboursOfNermin(app);
      app.server
        ..answer(
          'GET $familyPath',
          familyJson(
            change: {
              'nermin': {
                ...appOffJson(),
                'closeContactIds': ['mehmet', 'kemal'],
              },
              'mehmet': appOffJson(),
              'kemal': appOffJson(),
            },
          ),
        )
        ..answer(
          'GET $familyPath/members/nermin/protection',
          protectionJson(isOff: true),
        );
    },
  );
  shotScreen('family', 'person child', Links.person('can'), looks: tight);
  shotScreen(
    'family',
    'person end',
    Links.person('nermin'),
    looks: [
      for (final look in tight)
        if (look.textScale == 2) look,
    ],
    act: (tester, app) async {
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -3000));
      await tester.settle();
    },
  );
  shotScreen(
    'family',
    'person nothing',
    Links.person('mehmet'),
    me: 'can',
    looks: tight,
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(
        me: 'can',
        change: {
          'mehmet': {'phone': null, 'relation': null},
        },
      ),
    ),
  );
  shotScreen(
    'family',
    'person appear',
    Links.person('nermin'),
    act: (tester, app) => press(tester, 'Nermin'),
  );
  shotScreen(
    'family',
    'person more',
    Links.person('nermin'),
    looks: const [Look.tr, Look.enDark, Look.ar],
    act: more,
  );
  shotScreen(
    'family',
    'person role',
    Links.person('mehmet'),
    looks: const [Look.tr, Look.trHuge, Look.enDark],
    act: (tester, app) async {
      await more(tester, app);
      await press(tester, app.l10n.familyRole(whose: 'theirs'));
    },
  );
  shotScreen(
    'family',
    'person gone',
    Links.person('nobody'),
    looks: const [Look.tr],
  );
  shotScreen(
    'family',
    'contacts',
    '${Links.person('nermin')}/contacts',
    prepare: neighboursOfNermin,
  );
  shotScreen(
    'family',
    'contacts nobody',
    '${Links.person('nermin')}/contacts',
    looks: const [Look.tr, Look.trHuge, Look.enDark],
    prepare: (app) =>
        app.server.answer('GET ${contactsOf('nermin')}', listToJson(const [])),
  );
  shotScreen(
    'family',
    'close contacts',
    Links.home,
    act: (tester, app) async {
      unawaited(
        showCloseContactsSheet(
          tester.element(find.byType(Navigator).last),
          'nermin',
        ),
      );
      await tester.settle();
      await press(tester, 'Mehmet');
    },
  );
  shotScreen(
    'family',
    'close contacts off',
    Links.home,
    looks: const [Look.tr, Look.enDark, Look.trHuge],
    prepare: (app) =>
        closeContactsOff(app, ['mehmet', 'kemal'], ['mehmet', 'kemal']),
    act: (tester, app) async {
      unawaited(
        showCloseContactsSheet(
          tester.element(find.byType(Navigator).last),
          'nermin',
        ),
      );
      await tester.settle();
    },
  );
  shotScreen(
    'family',
    'number of somebody else',
    Links.home,
    act: (tester, app) async {
      unawaited(
        showPhoneSheet(
          tester.element(find.byType(Navigator).last),
          member: app.read(familyNowProvider)!.member('nermin'),
        ),
      );
      await tester.settle();
    },
  );

  // Handing it over.
  shotScreen('family', 'handover', Links.handover(familyId));
  shotScreen(
    'family',
    'handover to nobody',
    Links.handover(familyId),
    looks: const [Look.tr, Look.enDark, Look.ar, Look.trHuge],
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(who: ['ayse', 'zeynep', 'can']),
    ),
  );
}
