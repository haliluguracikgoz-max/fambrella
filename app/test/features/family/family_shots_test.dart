import 'dart:async';

import 'package:flutter/material.dart' show Navigator;

import '../../support/app.dart';

void main() {
  shotGroup('family');
  shotScreen('family', 'handover', Links.handover(familyId));
  shotScreen(
    'family',
    'handover to nobody',
    Links.handover(familyId),
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => app.server.answer(
      'GET $familyPath',
      familyJson(who: ['ayse', 'zeynep', 'can']),
    ),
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
      await tester.tap(find.text('Mehmet').last);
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
  shotScreen('family', 'members', '/family');
  shotScreen('family', 'person', Links.person('mehmet'));
  shotScreen('family', 'person settings', Links.memberSettings('mehmet'));
  shotScreen(
    'family',
    'person gone',
    Links.person('nobody'),
    looks: const [Look.tr],
  );
  shotScreen(
    'family',
    'invitation',
    Links.invite('K7M2QX'),
    prepare: (app) => app.server.answer('GET /invites/K7M2QX', {
      'valid': true,
      'familyName': familyName,
      'inviterName': 'Mehmet',
      'role': 'adult',
      'memberName': null,
    }),
  );
}
