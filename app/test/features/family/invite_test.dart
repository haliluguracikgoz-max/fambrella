import 'package:flutter/material.dart' show TextField;
import 'package:flutter/services.dart';

import '../../support/app.dart';
import 'family_samples.dart';

/// Asking somebody into the family, and what becomes of the invitation.
void main() {
  const call = 'POST $invitesPath';
  const page = '${Links.inviteSomebody}/$selin';

  Future<void> press(WidgetTester tester, String words) async {
    await tester.tap(find.text(words).last);
    await tester.settle();
  }

  bool canPrepare(WidgetTester tester) =>
      tester.widget<FbButton>(find.byType(FbButton).first).onPressed != null;

  /// As the server does it: a place for somebody with a name, and the invitation.
  void prepares(TestApp app, {String? member = selin}) =>
      app.server.on(call, (_) {
        if (member != null) inviteSelin(app, left: const Duration(hours: 48));
        return inviteJson(member: member);
      });

  testApp('a name, a role, and the place is ready', (tester, app) async {
    prepares(app);
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    await tester.enterText(find.byType(TextField), ' Selin ');
    await press(tester, 'Aile büyüğü');
    await press(tester, 'Daveti hazırla');
    final body = app.server.called(call).single.body! as Json;
    expect({...body}..remove('id'), {'name': 'Selin', 'role': 'elder'});

    expect(app.path, page);
    expect(find.text('Selin için yer hazır'), findsWidgets);
    expect(
      find.text('Davet 48 saat geçerli, bir kez kullanılır.'),
      findsOneWidget,
    );
    expect(find.text('K7M 4PX'), findsOneWidget);
    // Going back does not lead to the question again.
    app.router.pop();
    await tester.settle();
    expect(app.path, isNot(Links.inviteSomebody));
  });

  testApp('right after the family was made, the first minutes go on', (
    tester,
    app,
  ) async {
    prepares(app);
    await app.settings.set('user.setup', null);
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    await tester.enterText(find.byType(TextField), 'Selin');
    await press(tester, 'Daveti hazırla');
    expect(app.path, page);
    await press(tester, app.l10n.coreContinue);
    expect(app.path, startsWith('/start/'));
  });

  testApp('the name may stay empty', (tester, app) async {
    prepares(app, member: null);
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    await press(tester, 'Daveti hazırla');
    final body = app.server.called(call).single.body! as Json;
    expect({...body}..remove('id'), {'role': 'adult'});
    expect(app.path, '${Links.inviteSomebody}/invite-1');
    expect(find.text('Davet hazır'), findsWidgets);
  });

  testApp('for somebody of 13 to 17 it needs a parent or guardian', (
    tester,
    app,
  ) async {
    prepares(app);
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    const guardian = 'Annesi, babası veya vasisiyim.';
    expect(find.text(guardian), findsNothing);
    expect(canPrepare(tester), isTrue);
    await press(tester, '13–17 yaş');
    expect(find.text(guardian), findsOneWidget);
    expect(canPrepare(tester), isFalse);
    await press(tester, 'Daveti hazırla');
    expect(app.server.called(call), isEmpty);

    await press(tester, guardian);
    expect(canPrepare(tester), isTrue);
    await press(tester, 'Daveti hazırla');
    expect(
      app.server.called(call).single.body,
      allOf(containsPair('role', 'child'), containsPair('guardian', true)),
    );
  });

  testApp('a lost answer never keeps two places', (tester, app) async {
    app.server.on(call, (_) => throw const LostAnswer());
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    await press(tester, 'Daveti hazırla');
    expect(find.byType(FbProblem), findsOneWidget);
    prepares(app);
    await press(tester, 'Daveti hazırla');
    expect(app.path, page);
    final ids = {
      for (final request in app.server.called(call))
        (request.body! as Json)['id'],
    };
    expect(ids, hasLength(1));
  });

  testApp('the family is full: the words of the server stand on the page', (
    tester,
    app,
  ) async {
    app.server.on(
      call,
      (_) => throw const FakeError(
        409,
        'limit_reached',
        message: 'Bu ailede yer kalmadı.',
      ),
    );
    await app.open(tester, path: Links.inviteSomebody);
    await tester.settle();
    await press(tester, 'Daveti hazırla');
    expect(app.path, Links.inviteSomebody);
    expect(find.byType(FbProblem), findsOneWidget);
  });

  testApp('the message has the link and the code', (tester, app) async {
    final said = <Object?>[];
    const channel = MethodChannel('dev.fluttercommunity.plus/share');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (
      call,
    ) async {
      said.add((call.arguments as Map)['text']);
      return 'success';
    });
    inviteSelin(app);
    await app.open(tester, path: page);
    await tester.settle();
    await press(tester, 'Daveti gönder');
    expect(
      said.single,
      allOf(
        contains('https://www.fambrella.online/i/K7M4PX'),
        contains('K7M 4PX'),
        contains('Yılmaz'),
      ),
    );
  });

  testApp('an invitation that has run out is made anew for the same place', (
    tester,
    app,
  ) async {
    inviteSelin(app, left: const Duration(minutes: 2));
    await app.open(tester, path: page);
    await tester.settle();
    expect(
      find.text('Davet 2 dakika geçerli, bir kez kullanılır.'),
      findsOneWidget,
    );
    await tester.pump(const Duration(minutes: 3));
    await tester.settle();
    expect(find.text('Davet artık geçerli değil'), findsWidgets);
    // A code that opens nothing is not shown.
    expect(find.text('K7M 4PX'), findsNothing);
    expect(find.text('Daveti gönder'), findsNothing);

    app.server.on(call, (_) {
      final fresh = inviteJson(
        id: 'invite-2',
        code: 'QX9T3R',
        member: selin,
        left: const Duration(hours: 48, minutes: 3),
      );
      app.server.answer('GET $invitesPath', listToJson([fresh]));
      return fresh;
    });
    await press(tester, 'Yeni davet hazırla');
    expect(
      app.server.called(call).single.body,
      allOf(containsPair('memberId', selin), containsPair('role', 'adult')),
    );
    expect(find.text('QX9 T3R'), findsOneWidget);
  });

  testApp('a new invitation for somebody of 13 to 17 asks again', (
    tester,
    app,
  ) async {
    inviteSelin(app, left: Duration.zero, role: Role.child);
    app.server.answer(
      call,
      inviteJson(id: 'invite-2', code: 'QX9T3R', member: selin),
    );
    await app.open(tester, path: page);
    await tester.settle();
    await press(tester, 'Yeni davet hazırla');
    expect(app.server.called(call), isEmpty);
    await press(tester, 'Annesi, babası veya vasisiyim.');
    await press(tester, 'Yeni davet hazırla');
    expect(app.server.called(call).single.body, containsPair('guardian', true));
  });

  testApp('the place stays when whoever invited has left', (tester, app) async {
    // Their invitations end with them, the place does not.
    inviteSelin(app);
    app.server.answer('GET $invitesPath', listToJson(const []));
    await app.open(tester, path: page);
    await tester.settle();
    expect(find.text('Davet artık geçerli değil'), findsWidgets);
    expect(find.text('Yeni davet hazırla'), findsOneWidget);
  });

  testApp('taken back, the place goes as well', (tester, app) async {
    const gone = 'DELETE $familyPath/members/$selin';
    inviteSelin(app);
    app.server.on(gone, (_) {
      app.server
        ..answer('GET $familyPath', familyJson())
        ..answer('GET $invitesPath', listToJson(const []));
      return null;
    });
    await app.open(tester, path: page);
    await tester.settle();
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
    await press(tester, 'Daveti geri çek');
    expect(find.textContaining('ayırdığın yer de silinir'), findsOneWidget);
    await press(tester, 'Daveti geri çek');
    expect(app.server.called(gone), hasLength(1));
    expect(app.path, isNot(page));
  });

  testApp('one without a name is taken back by itself', (tester, app) async {
    const gone = 'DELETE $invitesPath/invite-1';
    app.server
      ..answer('GET $invitesPath', listToJson([inviteJson()]))
      ..on(gone, (_) {
        app.server.answer('GET $invitesPath', listToJson(const []));
        return null;
      });
    await app.open(tester, path: '${Links.inviteSomebody}/invite-1');
    await tester.settle();
    await tester.tap(find.byTooltip(app.l10n.coreMore));
    await tester.settle();
    await press(tester, 'Daveti geri çek');
    await press(tester, 'Daveti geri çek');
    expect(app.server.called(gone), hasLength(1));
  });

  testApp('the page sees it when the other phone has read the code', (
    tester,
    app,
  ) async {
    inviteSelin(app);
    await app.open(tester, path: page);
    await tester.settle();
    final json = familyJson(invited: [invitedJson('Selin')]);
    (json['members']! as List<Json>).last['status'] = 'active';
    app.server
      ..answer('GET $familyPath', json)
      ..answer('GET $invitesPath', listToJson(const []))
      ..emit('member.changed', {'memberId': selin});
    await tester.settle();
    expect(find.text('Selin aileye katıldı'), findsOneWidget);
    expect(find.text('K7M 4PX'), findsNothing);
  });

  testApp('so it does for an invitation without a name', (tester, app) async {
    app.server
      ..answer('GET $familyPath', familyJson(who: ['ayse', 'mehmet']))
      ..answer('GET $invitesPath', listToJson([inviteJson()]));
    await app.open(tester, path: '${Links.inviteSomebody}/invite-1');
    await tester.settle();
    app.server
      ..answer('GET $familyPath', familyJson(who: ['ayse', 'mehmet', 'kemal']))
      ..answer('GET $invitesPath', listToJson(const []))
      ..emit('member.changed', {'memberId': 'kemal'});
    await tester.settle();
    expect(find.text('Kemal aileye katıldı'), findsOneWidget);
  });

  testApp('an address that leads nowhere says so', (tester, app) async {
    app.server.answer('GET $invitesPath', listToJson(const []));
    await app.open(tester, path: '${Links.inviteSomebody}/nobody');
    await tester.settle();
    expect(find.text('Bu davet artık yok'), findsOneWidget);
  });
}
