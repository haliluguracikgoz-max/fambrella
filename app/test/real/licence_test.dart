// Started by `node tool/sim/licence.mjs`, which brings the server and a small RevenueCat.
// Without them there is nothing to test. What it prints is the report.
// ignore_for_file: avoid_print
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/domain/session/session_store.dart';
import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';

import '../support/app.dart';

const _api = String.fromEnvironment('REAL_API');
const _shop = String.fromEnvironment('REAL_SHOP');

Future<Object?> _call(String method, String url, [Object? body]) async {
  final client = HttpClient();
  final request = await client.openUrl(method, Uri.parse(url));
  if (body != null) {
    request.headers.contentType = ContentType.json;
    request.write(jsonEncode(body));
  }
  final answer = await request.close();
  final text = await utf8.decodeStream(answer);
  client.close();
  if (answer.statusCode >= 300) {
    throw StateError('$method $url ${answer.statusCode} $text');
  }
  return text.isEmpty ? null : jsonDecode(text);
}

Future<Object?> _server(String method, String path, [Object? body]) =>
    _call(method, '$_api/v1$path', body);
Future<Object?> _cat(String path) => _call('POST', '$_shop$path');

/// One address gets a code every sixty seconds, so the clock of the server jumps.
Future<String> _codeFor(String mail) async {
  await _server('POST', '/dev/clock', {'advanceSec': 61});
  await _server('POST', '/auth/otp', {'email': mail, 'lang': 'tr'});
  final answer = await _server('GET', '/dev/mail?to=$mail');
  final mails = answer is Map ? answer['items'] as List : answer! as List;
  return mails.cast<Json>().firstWhere((m) => m['kind'] == 'otp')['code']!
      as String;
}

/// The window of the store: the money goes to our little RevenueCat, or is held back.
class _Store implements Shop {
  bool tellsRevenueCat = true;
  final boughtFor = <String>[];

  @override
  Future<Offer> offer(String licenceId, Product product) async =>
      const Offer(price: r'$4.99');

  @override
  Future<Checkout> buy(String licenceId, Product product) async {
    boughtFor.add(licenceId);
    if (tellsRevenueCat) {
      await _cat('/buy?id=$licenceId&product=${product.name}');
    }
    return Checkout.paid;
  }

  @override
  Future<Checkout> restore(String licenceId) async => Checkout.nothing;

  @override
  Future<void> report(String licenceId) async {}
}

/// A phone on which somebody has signed in for real.
class _Phone {
  _Phone._(this.name, this.app, this.store);

  static var _count = 0;

  static Future<_Phone> signIn(String name, String mail) async {
    final code = await _codeFor(mail);
    final session =
        (await _server('POST', '/auth/verify', {
              'email': mail,
              'code': code,
              'terms': '2026-12-30',
              'device': {
                'installId':
                    '00000000-0000-4000-8000-${'${++_count}'.padLeft(12, '0')}',
                'kind': 'phone',
                'lang': 'tr',
                'platform': 'android',
                'model': 'Pixel',
                'osVersion': '16',
                'appVersion': '1.0.0',
                'timezone': 'Europe/Istanbul',
              },
            }))!
            as Json;
    final app = TestApp();
    final store = _Store();
    final base = Uri.parse(_api);
    app.replace.addAll([
      savedSessionProvider.overrideWithValue(SavedSession.fromJson(session)),
      shopProvider.overrideWithValue(store),
      appConfigProvider.overrideWithValue(
        AppConfig(apiBase: base, mapBase: base, siteBase: base),
      ),
      apiProvider.overrideWith(
        (ref) => ApiClient(
          base: base,
          tokens: ref.watch(tokenSourceProvider),
          language: () => ref.read(languageProvider).code,
        ),
      ),
      liveProvider.overrideWith((ref) {
        final live = LiveConnection(
          url: ref.watch(appConfigProvider).liveUrl,
          token: ({force = false}) =>
              ref.read(apiProvider).freshToken(force: force),
        );
        ref.onDispose(live.dispose);
        return live;
      }),
    ]);
    // A new phone knows of no family, not of the one all other tests begin with.
    await app.settings.set('user.memberships', null);
    final phone = _Phone._(name, app, store);
    app.container
      ..listen(licenceProvider, (_, _) {})
      ..listen(purchaseProvider, (_, _) {});
    final me = (await phone.api.get('/me'))! as Json;
    await app
        .read(licenceProvider.notifier)
        .take(Licence.fromJson(me['licence']! as Json));
    return phone;
  }

  final String name;
  final TestApp app;
  final _Store store;

  ApiClient get api => app.read(apiProvider);
  Licence get licence => app.read(licenceProvider)!;
  PurchaseController get purchase => app.read(purchaseProvider.notifier);
  LiveConnection get live => app.read(liveProvider);

  Future<void> connect() async {
    live.start();
    await until(
      '$name is connected',
      () => live.status.value == LiveStatus.ready,
    );
  }

  Future<void> becomes(LicenceState state) =>
      until('$name is ${state.name}', () => licence.state == state);

  void leave() => app.container.dispose();

  @override
  String toString() =>
      '$name: ${licence.state.name}, until ${licence.until}, kind ${licence.kind?.name}, renews ${licence.renews}, store ${licence.store?.name}';
}

Future<void> until(String what, bool Function() isSo) async {
  final watch = Stopwatch()..start();
  while (!isSo()) {
    if (watch.elapsed > const Duration(seconds: 30)) fail('never: $what');
    await Future<void>.delayed(const Duration(milliseconds: 50));
  }
  print('  ok  $what (${watch.elapsedMilliseconds} ms)');
}

Future<void> _end(String mail) =>
    _server('POST', '/dev/licence', {'email': mail, 'state': 'ended'});

final Matcher _isRefused = throwsA(
  isA<ApiError>().having((e) => e.code, 'code', ApiErrorCode.licenceRequired),
);

double _days(DateTime? end) => end!.difference(DateTime.now()).inMinutes / 1440;

void main() {
  test(
    'the licence of the app against the real server',
    () async {
      const ayse = 'ayse@example.com';
      print('1. seven free days, the same on every phone of this e-mail');
      final first = await _Phone.signIn('phone', ayse);
      final second = await _Phone.signIn('tablet', ayse);
      print('  $first');
      expect(first.licence.state, LicenceState.trial);
      expect(_days(first.licence.until), inInclusiveRange(6.9, 7.1));
      expect(first.licence.hasAlarms, isTrue);
      expect(second.licence.id, first.licence.id);
      expect(second.licence.until, first.licence.until);
      await first.api.patch('/me', {'displayName': 'Ayşe'});
      final state =
          (await first.api.post('/families', {'name': 'Bizimkiler'}))! as Json;
      final id = (state['family']! as Json)['id']! as String;
      await first.connect();
      await second.connect();

      print(
        '2. the free days are over: both close, and what has to stay open does',
      );
      await _end(ayse);
      await first.becomes(LicenceState.ended);
      await second.becomes(LicenceState.ended);
      expect(first.app.read(isClosedProvider), isTrue);
      for (final path in [
        '/me',
        '/families/$id',
        '/me/devices',
        '/me/sos',
        '/me/export',
      ]) {
        await first.api.get(path);
      }
      for (final path in ['/families/$id/feed', '/families/$id/places']) {
        await expectLater(first.api.get(path), _isRefused, reason: path);
      }

      print(
        '3. paid, but RevenueCat has not heard of it: nothing opens by itself',
      );
      first.store.tellsRevenueCat = false;
      unawaited(first.purchase.buy(Product.subscription));
      await until(
        'the store has the money',
        () => first.app.read(purchaseProvider)?.step == PurchaseStep.paid,
      );
      await Future<void>.delayed(const Duration(seconds: 9));
      expect(first.licence.state, LicenceState.ended);
      expect(first.app.read(purchaseProvider)?.step, PurchaseStep.paid);
      expect(first.store.boughtFor.single, first.licence.id);

      print('4. RevenueCat knows and calls the server: phone and tablet open');
      await _cat(
        '/buy?id=${first.licence.id}&product=subscription&hook=INITIAL_PURCHASE',
      );
      await first.becomes(LicenceState.active);
      await second.becomes(LicenceState.active);
      await until(
        'the purchase is forgotten',
        () => first.app.read(purchaseProvider) == null,
      );
      print('  $first\n  $second');
      expect(second.licence.kind, LicenceKind.subscription);
      expect(second.licence.renews, isTrue);
      expect(second.licence.store, LicenceStore.play);
      expect(_days(second.licence.until), inInclusiveRange(364.9, 365.1));
      expect(second.store.boughtFor, isEmpty);
      await second.api.get('/families/$id/feed');

      print('5. a new phone with the same e-mail is licensed at once');
      final third = await _Phone.signIn('new phone', ayse);
      print('  $third');
      expect(third.licence.state, LicenceState.active);
      expect(third.licence.until, first.licence.until);
      await third.api.get('/families/$id/feed');

      print('6. somebody else is not');
      const mehmet = 'mehmet@example.com';
      final other = await _Phone.signIn('Mehmet', mehmet);
      print('  $other');
      expect(other.licence.state, LicenceState.trial);
      expect(other.licence.id, isNot(first.licence.id));

      print(
        '7. bought without any hook: the app asks, and the server asks RevenueCat',
      );
      await _end(mehmet);
      await other.app.read(licenceProvider.notifier).refresh();
      expect(other.licence.state, LicenceState.ended);
      await other.purchase.buy(Product.subscription);
      print('  $other');
      expect(other.licence.state, LicenceState.active);
      expect(other.app.read(purchaseProvider), isNull);

      print('8. deleted and signed up again: the licence is still there');
      await _server('POST', '/auth/delete', {
        'email': mehmet,
        'code': await _codeFor(mehmet),
      });
      final again = await _Phone.signIn('Mehmet again', mehmet);
      print('  $again');
      expect(again.licence.id, other.licence.id);
      expect(again.licence.state, LicenceState.active);
      again.leave();

      print('9. the subscription runs out: everything of this e-mail closes');
      await _cat('/expire?id=${first.licence.id}&hook=EXPIRATION');
      await first.becomes(LicenceState.ended);
      await second.becomes(LicenceState.ended);
      await expectLater(third.api.get('/families/$id/feed'), _isRefused);
      await third.becomes(LicenceState.ended);

      print('10. Zeynep, 15: only the single year, on top of her free days');
      const zeynep = 'zeynep@example.com';
      await _server('POST', '/dev/licence', {'email': ayse, 'state': 'active'});
      await first.becomes(LicenceState.active);
      final invite =
          (await first.api.post('/families/$id/invites', {
                'role': 'child',
                'guardian': true,
                'name': 'Zeynep',
              }))!
              as Json;
      final child = await _Phone.signIn('Zeynep', zeynep);
      await child.api.post('/invites/${invite['code']}/accept', {
        'displayName': 'Zeynep',
        'mode': 'precise',
      });
      await child.app.read(sessionProvider.notifier).reload();
      expect(child.app.read(paysOnceProvider), isTrue);
      expect(child.app.read(productProvider), Product.year);
      final free = child.licence.until!;
      await child.purchase.buy(Product.year);
      print('  $child');
      expect(child.licence.state, LicenceState.active);
      expect(child.licence.kind, LicenceKind.year);
      expect(child.licence.renews, isFalse);
      expect(child.licence.until!.difference(free).inMinutes, 365 * 1440);
      final laptop = await _Phone.signIn('second phone of Zeynep', zeynep);
      print('  $laptop');
      expect(laptop.licence.kind, LicenceKind.year);
      expect(laptop.licence.until, child.licence.until);

      print('11. RevenueCat is down: nobody loses anything');
      await _cat('/down?is=yes');
      await child.app.read(licenceProvider.notifier).refresh();
      expect(child.licence.state, LicenceState.active);
      await _cat('/down?is=no');

      for (final phone in [first, second, third, other, child, laptop]) {
        phone.leave();
      }
    },
    skip: _api.isEmpty,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
