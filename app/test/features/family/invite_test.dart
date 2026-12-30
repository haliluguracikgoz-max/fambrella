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

  /// The first names from the start to the end, with a star for the lit panel.
  List<String> underUmbrella(WidgetTester tester) {
    final umbrella = tester.widget<FbUmbrella>(find.byType(FbUmbrella));
    return [
      for (final (i, place) in umbrella.places.indexed)
        '${place?.name ?? ''}${i == umbrella.lit ? ' *' : ''}',
    ];
  }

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

  testApp('once it was shared, going on is the button that counts', (
    tester,
    app,
  ) async {
    /// The label and the place of the filled button, and where the other one is.
    (String, double, double) buttons() {
      final [send, next] = [
        for (final words in ['Daveti gönder', 'Devam et'])
          find.ancestor(of: find.text(words), matching: find.byType(FbButton)),
      ];
      Color? fill(Finder button) => tester
          .widget<FbTap>(
            find.descendant(of: button, matching: find.byType(FbTap)),
          )
          .color;
      final action = tester.element(send).colors.action;
      final filled = [
        if (fill(send) == action) 'Daveti gönder',
        if (fill(next) == action) 'Devam et',
      ];
      return (
        filled.single,
        tester.getTopLeft(send).dy,
        tester.getTopLeft(next).dy,
      );
    }

    inviteSelin(app, who: ['ayse']);
    await app.settings.set('user.setup', null);
    await app.open(tester, path: page);
    await tester.settle();
    final (filled, send, next) = buttons();
    expect(filled, 'Daveti gönder');

    // Without a share sheet nothing has happened yet.
    await press(tester, 'Daveti gönder');
    expect(buttons(), (filled, send, next));

    final said = sharesInto(tester);
    await press(tester, 'Daveti gönder');
    expect(said, hasLength(1));
    expect(buttons(), ('Devam et', send, next), reason: 'the places stay');
    await press(tester, 'Daveti gönder');
    expect(said, hasLength(2), reason: 'it can be sent again');
    await press(tester, 'Devam et');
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
    final said = sharesInto(tester);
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
    selinJoins(app);
    await tester.settle();
    expect(find.text('Selin aileye katıldı'), findsOneWidget);
    expect(find.text('Artık 7 kişisiniz.'), findsOneWidget);
    expect(find.text('K7M 4PX'), findsNothing);
    // In the middle, with two others and not with whoever holds the phone.
    expect(underUmbrella(tester), ['Mehmet', 'Selin *', 'Zeynep']);

    await press(tester, app.l10n.coreContinue);
    expect(app.path, isNot(page));
  });

  testApp('in a family of two I stand beside the new face', (
    tester,
    app,
  ) async {
    inviteSelin(app);
    await app.open(tester, path: page);
    await tester.settle();
    selinJoins(app, who: ['ayse']);
    await tester.settle();
    expect(find.text('Artık 2 kişisiniz.'), findsOneWidget);
    expect(underUmbrella(tester), ['Ayşe', 'Selin *', '']);
  });

  testApp('the umbrella comes down, and then the face', (tester, app) async {
    inviteSelin(app);
    await app.open(tester, path: page);
    await tester.settle();
    selinJoins(app);
    double top(String name) => tester.getTopLeft(find.text(name)).dy;
    final seen = <double>[];
    for (var i = 0; i < 60; i++) {
      await tester.pump(const Duration(milliseconds: 16));
      if (find.byType(FbUmbrella).evaluate().isNotEmpty) {
        seen.add(top('Mehmet'));
      }
    }
    expect(seen.first, lessThan(100), reason: 'it starts above');
    expect(seen.last, greaterThan(300));
    for (var i = 1; i < seen.length; i++) {
      expect(seen[i], greaterThanOrEqualTo(seen[i - 1]));
    }
  });

  testApp('without movement it hangs there at once', (tester, app) async {
    inviteSelin(app);
    await app.open(tester, path: page);
    await tester.settle();
    selinJoins(app);
    while (find.byType(FbUmbrella).evaluate().isEmpty) {
      await tester.pump(const Duration(milliseconds: 1));
    }
    await tester.pump();
    final there = tester.getTopLeft(find.text('Mehmet'));
    expect(there.dy, greaterThan(300));
    await tester.settle();
    expect(tester.getTopLeft(find.text('Mehmet')), there);
  }, look: const Look(reduceMotion: true));

  testApp('right after the family was made, back also goes on', (
    tester,
    app,
  ) async {
    inviteSelin(app);
    await app.settings.set('user.setup', null);
    await app.open(tester, path: page);
    await tester.settle();
    selinJoins(app, who: ['ayse']);
    await tester.settle();
    await tester.binding.handlePopRoute();
    await tester.settle();
    expect(app.path, startsWith('/start/'));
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
