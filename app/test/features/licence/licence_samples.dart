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

  /// The same for the single year, when it is another way.
  Checkout? boughtOnce;
  Checkout restored = Checkout.nothing;

  /// The single year may be missing while the subscription is there.
  bool sellsYear = true;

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
  Future<Offer> offer(String licenceId, Product product) async {
    final offer = await _answer(
      'offer ${product.name}',
      licenceId,
      const Offer(price: '₺249,99'),
    );
    if (product == Product.year && !sellsYear) {
      throw const ShopError(ShopProblem.silent);
    }
    return offer;
  }

  @override
  Future<Checkout> buy(String licenceId, Product product) => _answer(
    'buy ${product.name}',
    licenceId,
    product == Product.year ? boughtOnce ?? bought : bought,
  );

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
  kind: 'subscription',
);

/// The single year of somebody of 13 to 17 is over.
final endedOnceJson = licenceJson(
  state: 'ended',
  until: ago(_yesterday),
  store: 'play',
  kind: 'year',
);

/// The same where nobody hears an alarm any more, see `LICENCE_ALARMS=closed`.
final endedWithoutAlarmsJson = {
  ...endedJson,
  'alarms': false,
  'alarmsWhenOff': false,
};

/// The free days while the app is tried out before it is published: they begin weeks
/// later, see `LICENCE_OPEN_UNTIL`.
final longTrialJson = licenceJson(until: '2027-02-22T12:00:00.000Z');

/// The last days of a single year: the first message about it has come.
final yearNearlyOverJson = paidYearJson(until: '2027-01-01T12:00:00.000Z');
const _yesterday = Duration(days: 1);

/// The server says [licence] wherever it speaks about it.
void setLicence(TestApp app, Json licence, {String me = 'ayse'}) => app.server
  ..answer('GET /me', {
    'silentSosFrom': null,
    'user': userJson(id: me),
    'memberships': [membershipJson(me: me)],
    'licence': licence,
  })
  ..answer('GET /me/licence', licence)
  ..answer('POST /me/licence/refresh', licence);

/// Nermin, or [me], uses the big buttons.
void useBigButtons(TestApp app, {String me = 'nermin'}) => app.server.answer(
  'GET $familyPath',
  familyJson(
    me: me,
    change: {
      me: {'simpleMode': true},
    },
  ),
);
