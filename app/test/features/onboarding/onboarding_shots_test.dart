import 'package:flutter/foundation.dart';

import '../../support/app.dart';
import '../family/family_samples.dart';
import 'newcomer.dart';

const _code = 'K7M4PX';
const _few = [Look.tr, Look.trDark, Look.ar, Look.trHuge];
const _one = [Look.tr];

/// Every page of the first minutes in every look. Pages with a field have the keyboard
/// open, because nobody ever sees them without it.
void main() {
  shotGroup('onboarding', columns: 6);

  void page(
    String name,
    String path, {
    List<Look> looks = Look.all,
    void Function(TestApp app, Newcomer server)? prepare,
    Future<void> Function(WidgetTester tester, TestApp app)? act,
  }) => shotScreen(
    'onboarding',
    name,
    path,
    looks: looks,
    prepare: (app) => prepare?.call(app, Newcomer(app, name: 'Ayşe')),
    act: act,
  );

  void isInvited(TestApp app, Newcomer server, {Role role = Role.elder}) {
    server
      ..user['displayName'] = 'Nermin'
      ..invite(_code, role: role);
  }

  Future<void> Function(WidgetTester, TestApp) typed(String? text) =>
      (tester, app) async {
        if (text != null) {
          final field = find.byWidgetPredicate(
            (widget) => widget is FbTextField || widget is FbCodeField,
          );
          await tester.enterText(field, text);
        }
        openKeyboard(tester);
      };

  page(
    'name_empty',
    '/start/name',
    looks: _one,
    prepare: (_, _) {},
    act: typed(''),
  );
  page('name', '/start/name', prepare: (_, _) {}, act: typed('Ayşe'));
  page('family', '/start/family', prepare: (_, _) {});
  page('new', '/start/new', prepare: (_, _) {}, act: typed('Bizimkiler'));
  page(
    'new_refused',
    '/start/new',
    looks: _few,
    prepare: (_, server) => server.isMinor(),
    act: (tester, app) async {
      await typed('Bizimkiler')(tester, app);
      await tester.pump();
      final old = FlutterError.onError;
      FlutterError.onError = (details) {
        debugPrint('SEEN ${details.exceptionAsString()}\n${details.stack}');
        old?.call(details);
      };
      await tester.tap(find.text(app.l10n.onboardingNewDone));
    },
  );
  page('join', '/start/code', prepare: (_, _) {}, act: typed('K7'));
  page(
    'join_gone',
    '/start/code',
    looks: _one,
    prepare: (app, _) =>
        app.server.answer('GET /invites/$_code', {'valid': false}),
    act: typed(_code),
  );

  page('invited', '/i/$_code', prepare: isInvited);
  page(
    'invited_child',
    '/i/$_code',
    looks: const [Look.tr, Look.en],
    prepare: (app, server) => isInvited(app, server, role: Role.child),
  );
  page(
    'invited_adult',
    '/i/$_code',
    looks: _one,
    prepare: (app, server) => isInvited(app, server, role: Role.adult),
  );
  page(
    'invited_gone',
    '/i/$_code',
    looks: _few,
    prepare: (app, _) =>
        app.server.answer('GET /invites/$_code', {'valid': false}),
  );
  page(
    'joined',
    '/i/$_code',
    looks: _few,
    prepare: isInvited,
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.onboardingAccept));
      await tester.pump(const Duration(milliseconds: 200));
    },
  );

  void hasJoined(TestApp app, Newcomer server) {
    server
      ..user['displayName'] = 'Nermin'
      ..join();
  }

  page(
    'share',
    Links.startSharing,
    prepare: hasJoined,
    act: (tester, app) async => tester.tap(find.byType(FbSwitch).last),
  );
  page(
    'share_choice',
    Links.startSharing,
    looks: const [Look.tr, Look.trDark, Look.en],
    prepare: hasJoined,
    act: (tester, app) async => tester.tap(find.text('Mehmet')),
  );

  page(
    'share_child',
    Links.startSharing,
    looks: _few,
    prepare: (_, server) => server.join(me: 'zeynep'),
    act: (tester, app) async => tester.tap(find.byType(FbSwitch).first),
  );

  page(
    'invite_who',
    Links.inviteSomebody,
    prepare: (_, server) => server.found('Bizimkiler'),
  );
  final invitation = Links.invitation(selin);
  void hasInvited(TestApp app, Newcomer server) {
    server.found('Bizimkiler');
    inviteSelin(app, who: ['ayse'], left: const Duration(hours: 48));
  }

  page('invite', invitation, prepare: hasInvited);
  page(
    'invite_shared',
    invitation,
    prepare: hasInvited,
    act: (tester, app) async {
      sharesInto(tester);
      await tester.tap(find.text(app.l10n.familySend));
    },
  );

  void hasFamily(TestApp app, Newcomer server) {
    server.found('Bizimkiler');
    app.phone.core.lacks(Guard.values);
    app.phone.core.language = app.look.language.code;
  }

  page('location_1', '/start/location', prepare: hasFamily);
  page(
    'location_2',
    '/start/location',
    prepare: hasFamily,
    act: (tester, app) async {
      await tester.tap(find.text(app.l10n.coreContinue));
      await tester.pumpAndSettle();
    },
  );
  page('notifications', '/start/notifications', prepare: hasFamily);
  page('battery', '/start/battery', prepare: hasFamily);
  page('sound', '/start/sound', prepare: hasFamily);
  page('sms', Links.smsDisclosure, looks: _few, prepare: hasFamily);

  void isReady(TestApp app, Newcomer server) => server.join(me: 'ayse');
  page('protected', '/start/protected', prepare: isReady);
  // Android has refused what somebody said yes to.
  page(
    'protected_lacking',
    '/start/protected',
    looks: _few,
    prepare: (app, server) {
      isReady(app, server);
      app.phone.core.lacks([Guard.backgroundLocation, Guard.silentOverride]);
    },
  );
  page(
    'protected_refused',
    '/start/protected',
    looks: const [Look.tr, Look.trDark, Look.en, Look.ar, Look.trHuge],
    prepare: (app, server) {
      isReady(app, server);
      app.settings.set('user.answered', 'name,location:no');
      app.phone.core.lacks([Guard.location, Guard.backgroundLocation]);
    },
  );
  page(
    'protected_alone',
    '/start/protected',
    prepare: (_, server) => server.found('Bizimkiler', invited: ['Mehmet']),
  );
}
