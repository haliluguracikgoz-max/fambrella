import 'package:clock/clock.dart';
import 'package:fambrella/features/auth/ui/code_screen.dart';

import '../../support/app.dart';

/// A keyboard as high as on most phones, to see what stays above it.
void _openKeyboard(WidgetTester tester) => tester.view.viewInsets =
    FakeViewPadding(bottom: 280 * tester.view.devicePixelRatio);

const _code = 'K7M4PX';

void _isInvited(TestApp app, {bool isValid = true}) {
  app.settings.set('app.invite', _code);
  app.server.answer(
    'GET /invites/$_code',
    isValid
        ? {
            'valid': true,
            'familyName': 'Bizimkiler',
            'inviterName': 'Ayşe Yılmaz',
            'role': 'elder',
            'memberName': 'Nermin',
          }
        : {'valid': false},
  );
}

/// Another device has signed this phone out.
Future<void> _signOutElsewhere(WidgetTester tester, TestApp app) async {
  app.phone.core.isEndedElsewhere = true;
  await app.wait(
    tester,
    app.read(sessionProvider.notifier).forgetIfEndedElsewhere(),
  );
  await tester.pumpAndSettle();
  expect(app.path, Links.welcome);
}

Future<void> _type(WidgetTester tester, String address) async {
  await tester.enterText(find.byType(FbTextField), address);
  await tester.pump(const Duration(seconds: 1));
  _openKeyboard(tester);
}

Future<void> _toCode(WidgetTester tester, TestApp app) async {
  await _type(tester, 'ayse@example.com');
  await tester.tap(find.byType(FbButton).last);
  await tester.pumpAndSettle();
  expect(app.path, CodeScreen.path);
}

void main() {
  shotGroup('auth', columns: 6);
  const few = [Look.tr, Look.trDark, Look.ar, Look.trHuge];

  shotScreen('auth', 'welcome', Links.welcome, me: null);
  shotScreen(
    'auth',
    'welcome_invited',
    Links.welcome,
    me: null,
    looks: few,
    prepare: _isInvited,
  );
  shotScreen(
    'auth',
    'welcome_gone',
    Links.welcome,
    me: null,
    looks: const [Look.tr, Look.en],
    prepare: (app) => _isInvited(app, isValid: false),
  );
  shotScreen(
    'auth',
    'signed_out',
    Links.home,
    looks: const [Look.tr, Look.en, Look.trHuge],
    act: _signOutElsewhere,
  );

  shotScreen(
    'auth',
    'address',
    Links.signIn,
    me: null,
    act: (tester, app) => _type(tester, 'ayse@example.con'),
  );
  shotScreen(
    'auth',
    'address_again',
    Links.signIn,
    me: null,
    looks: few,
    prepare: (app) => app.settings.set(
      'user.known',
      '{"id": "user-ayse", "email": "ayse@example.com"}',
    ),
    act: (tester, app) async => _openKeyboard(tester),
  );
  shotScreen(
    'auth',
    'address_wrong',
    Links.signIn,
    me: null,
    looks: const [Look.tr],
    act: (tester, app) async {
      await _type(tester, 'ayse@');
      await tester.tap(find.byType(FbButton).last);
    },
  );
  shotScreen(
    'auth',
    'code',
    Links.signIn,
    me: null,
    act: (tester, app) async {
      await _toCode(tester, app);
      await tester.enterText(find.byType(FbCodeField), '481');
    },
  );
  shotScreen(
    'auth',
    'code_newcomers',
    Links.signIn,
    me: null,
    looks: const [Look.tr, Look.en, Look.trHuge],
    prepare: (app) => app.server.answer('POST /auth/otp', {
      'newcomersFrom': timeToJson(
        clock.now().add(const Duration(minutes: 150)),
      ),
    }),
    act: _toCode,
  );
  for (final (name, answer) in [
    (
      'code_wrong',
      const FakeError(422, 'code_invalid', details: {'triesLeft': 3}),
    ),
    ('code_dead', const FakeError(422, 'code_expired')),
    (
      'code_problem',
      const FakeError(500, 'internal', message: 'Bizde bir şey ters gitti.'),
    ),
  ]) {
    shotScreen(
      'auth',
      name,
      Links.signIn,
      me: null,
      looks: const [Look.tr],
      prepare: (app) => app.server.on('POST /auth/verify', (_) => throw answer),
      act: (tester, app) async {
        await _toCode(tester, app);
        await tester.enterText(find.byType(FbCodeField), '481290');
      },
    );
  }
}
