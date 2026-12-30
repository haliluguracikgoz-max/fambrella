import 'dart:async';

import 'package:fambrella/features/licence/data/shop.dart';

import '../../support/app.dart';

/// Google Play and RevenueCat on the phone of a test. The price is an invented one.
class FakeShop implements Shop {
  FakeShop(TestApp app) {
    app.replace.add(shopProvider.overrideWithValue(this));
  }

  /// Why the store cannot say or sell anything.
  ShopProblem? problem;

  /// How the window of the store closes.
  Checkout bought = Checkout.paid;
  Checkout restored = Checkout.nothing;

  /// Holds back every answer until it completes.
  Completer<void>? holds;

  /// What the app wanted from the store, and for whom.
  final calls = <(String, String)>[];

  Future<T> _answer<T>(String call, String licenceId, T answer) async {
    calls.add((call, licenceId));
    await holds?.future;
    if (problem case final problem?) throw ShopError(problem);
    return answer;
  }

  @override
  Future<Offer> offer(String licenceId) =>
      _answer('offer', licenceId, const Offer(price: '₺249,99'));

  @override
  Future<Checkout> buy(String licenceId) => _answer('buy', licenceId, bought);

  @override
  Future<Checkout> restore(String licenceId) =>
      _answer('restore', licenceId, restored);

  @override
  Future<void> report(String licenceId) => _answer('report', licenceId, null);
}

final endedJson = licenceJson(state: 'ended', until: ago(_yesterday));
final endedYearJson = licenceJson(
  state: 'ended',
  until: ago(_yesterday),
  store: 'play',
);
const _yesterday = Duration(days: 1);

/// The server says [licence] wherever it speaks about it.
void setLicence(TestApp app, Json licence, {String me = 'ayse'}) => app.server
  ..answer('GET /me', {
    'user': userJson(id: me),
    'memberships': [membershipJson(me: me)],
    'licence': licence,
  })
  ..answer('GET /me/licence', licence)
  ..answer('POST /me/licence/refresh', licence);

/// Nermin uses the big buttons.
void useBigButtons(TestApp app) => app.server.answer(
  'GET $familyPath',
  familyJson(
    me: 'nermin',
    change: {
      'nermin': {'simpleMode': true},
    },
  ),
);
