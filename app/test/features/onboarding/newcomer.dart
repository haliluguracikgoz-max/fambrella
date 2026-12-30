import 'dart:convert';

import '../../support/app.dart';

/// The server as somebody meets it who comes for the first time: it knows nothing but
/// what the test has done so far. For a test that begins after signing in, leave out
/// `me: null`.
class Newcomer {
  Newcomer(this._app, {String? name}) {
    user = {
      ...userJson(),
      'displayName': name,
      'phone': null,
      'consents': {'terms': null, 'health': null},
    };
    _app.settings
      ..set('user.setup', null)
      ..set('user.memberships', jsonEncode(listToJson([])));
    _app.server
      ..on('POST /auth/verify', (request) {
        final body = request.body! as Json;
        user = {...user, 'email': body['email']};
        return {...sessionJson(), 'user': user, 'isNewUser': true};
      })
      ..on(
        'GET /me',
        (_) => {
          'user': user,
          'memberships': _memberships,
          'licence': licenceJson(),
        },
      )
      ..on('PATCH /me', (request) {
        return user = {...user, ...request.body! as Json};
      })
      ..on('POST /families', (request) {
        final body = request.body! as Json;
        if (!families.any((family) => family['id'] == body['id'])) {
          families.add(body);
          _answerFor(body['id'] as String, 'ayse', const ['ayse']);
        }
        if (losesNextAnswer) {
          losesNextAnswer = false;
          throw const LostAnswer();
        }
        return familyJson(who: const ['ayse']);
      });
  }

  final TestApp _app;

  late Json user;

  /// Families that were started here.
  final families = <Json>[];

  /// What was sent with the yes to an invitation.
  Json? accepted;

  /// What this person has answered for the others, by member id. Everybody else is off.
  final shares = <String, String>{};

  /// Who may sound a siren here, once somebody has changed it.
  String? siren;

  /// The next family is made, but the phone does not hear of it.
  bool losesNextAnswer = false;

  var _memberships = <Json>[];

  /// The first two minutes are over: there is a family with nobody else in it, and
  /// perhaps places for those who are [invited].
  void found(String name, {List<String> invited = const []}) {
    families.add({'id': familyId, 'name': name});
    _answerFor(familyId, 'ayse', const ['ayse'], invited);
    _remember();
  }

  /// Ayşe calls Nermin into her family with [code].
  void invite(String code, {Role role = Role.elder}) {
    invitation(_app, code, role: role);
    _app.server.on('POST /invites/$code/accept', (request) {
      accepted = request.body! as Json;
      return join();
    });
  }

  /// Only what the invitation says, also for somebody who is not new.
  static void invitation(TestApp app, String code, {Role role = Role.elder}) =>
      app.server.answer('GET /invites/$code', {
        'valid': true,
        'familyName': 'Bizimkiler',
        'inviterName': 'Ayşe Yılmaz',
        'role': role.wire,
        'memberName': 'Nermin',
      });

  /// Nermin is in the family and shares with nobody yet. Or the family has come together
  /// around [me].
  Json join({String me = 'nermin'}) {
    final family = _answerFor(familyId, me, const [
      'ayse',
      'mehmet',
      'zeynep',
      'nermin',
    ]);
    _remember();
    return family;
  }

  /// The server knows somebody as 13–17 from a family they were in.
  void isMinor() => _app.server.on(
    'POST /families',
    (_) => throw const FakeError(403, 'forbidden', message: adultsFound),
  );

  static const adultsFound =
      'Aileyi yalnızca 18 yaşını doldurmuş biri kurabilir. Bir yetişkin kursun, '
      'sonra seni davet etsin.';

  void _remember() => _app.settings.set(
    'user.memberships',
    jsonEncode(listToJson(_memberships)),
  );

  Json _answerFor(
    String id,
    String me,
    List<String> who, [
    List<String> invited = const [],
  ]) {
    final path = '/families/$id';
    final family = {
      ...familyJson(
        me: me,
        who: who,
        invited: [for (final name in invited) invitedJson(name)],
      ),
      'family': {'id': id, 'name': 'Bizimkiler'},
    };
    _memberships = [
      {
        ...membershipJson(me: me),
        'family': {'id': id, 'name': 'Bizimkiler'},
      },
    ];
    _app.server
      ..answer('GET $path', family)
      ..answer('GET $path/places', listToJson([]))
      ..answer('GET $path/locations', {'items': <Json>[], 'hidden': <Json>[]})
      ..answer('GET $path/members/$me/emergency-contacts', listToJson([]))
      ..on(
        'GET $path/members/$me/safety',
        (_) => {
          'inactivity': {'enabled': true},
          'siren': {'allow': siren ?? 'family'},
        },
      )
      ..on('PUT $path/members/$me/safety', (request) {
        final body = request.body! as Json;
        expect(body, contains('inactivity'), reason: 'the rest stays as it is');
        siren = body.object('siren', (siren) => siren.str('allow'));
        return body;
      })
      ..on(
        'GET $path/shares',
        (_) => listToJson([
          for (final other in who)
            if (other != me)
              {
                'memberId': other,
                'mine': {
                  'mode': shares[other] ?? 'off',
                  'chosen': shares.containsKey(other),
                  'temp': null,
                },
                'theirs': {'mode': 'precise'},
                'visible': (shares[other] ?? 'off') != 'off',
              },
        ]),
      );
    for (final other in who) {
      _app.server.on('PUT $path/shares/$other', (request) {
        shares[other] = (request.body! as Json).str('mode');
        return null;
      });
    }
    return family;
  }
}

/// A keyboard as high as on most phones.
void openKeyboard(WidgetTester tester) => tester.view.viewInsets =
    FakeViewPadding(bottom: 280 * tester.view.devicePixelRatio);

extension FirstMinutes on TestApp {
  /// What Android was asked for, in this order.
  List<String> get asked => [
    for (final call in phone.core.calls)
      if (call.startsWith('fix ')) call.substring(4),
  ];

  /// Taps the button or the choice with these words, and waits until all is quiet.
  Future<void> press(
    WidgetTester tester,
    String words, {
    bool settle = true,
  }) async {
    final target = find.text(words);
    await tester.ensureVisible(target);
    await tester.tap(target);
    settle ? await tester.pumpAndSettle() : await tester.pump();
  }

  /// The moment after a yes to an invitation, until the next page is there.
  Future<void> isWelcomed(WidgetTester tester) async {
    await tester.pump(const Duration(seconds: 2));
    await tester.pumpAndSettle();
  }

  bool canPress(WidgetTester tester, String words) =>
      tester
          .widget<FbButton>(
            find.ancestor(
              of: find.text(words),
              matching: find.byType(FbButton),
            ),
          )
          .onPressed !=
      null;

  Future<void> signIn(WidgetTester tester, String email) async {
    await press(tester, l10n.authStart);
    await tester.enterText(find.byType(FbTextField), email);
    await press(tester, l10n.authSendCode);
    await tester.enterText(find.byType(FbCodeField), '482913');
    await tester.pumpAndSettle();
  }
}
