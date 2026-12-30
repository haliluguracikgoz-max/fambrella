import 'dart:async';
import 'dart:convert';

import 'package:fambrella/features/plan/data/payment.dart';

import '../../support/app.dart';

const billing = 'POST /billing/google';

/// A second family in which Ayşe is, made up like the first one.
const otherId = 'demir';
const _me = {familyId: 'ayse', otherId: 'ayse-demir'};

/// The prices of the drawing. They are made up.
const yearly = PlusOffer(
  id: 'offer-yearly',
  period: PlusPeriod.yearly,
  price: '₺399,99',
  amount: 399.99,
);
const monthly = PlusOffer(
  id: 'offer-monthly',
  period: PlusPeriod.monthly,
  price: '₺49,99',
  amount: 49.99,
);

/// What Google Play gives to somebody who has paid for [family].
PlusPurchase purchaseFor(String family, {bool isConfirmed = false}) =>
    _purchase(accountOf(family), isConfirmed: isConfirmed);

PlusPurchase _purchase(String accountId, {bool isConfirmed = false}) =>
    PlusPurchase(
      text: '{"productId":"family_plus","purchaseToken":"token-1"}',
      signature: 'c2lnbmF0dXJl',
      token: 'token-1',
      accountId: accountId,
      isConfirmed: isConfirmed,
    );

/// Google Play, and behind it a server that believes what the phone proves.
class FakePlay implements Shop {
  FakePlay(TestApp app) : _server = app.server {
    app.replace.add(shopProvider.overrideWithValue(this));
    for (final id in _me.keys) {
      _server.on('GET /families/$id/plan', (_) => planOf(id));
    }
    _server
      ..on('GET $familyPath', (_) => _family())
      ..on(billing, _onProof);
  }

  final FakeServer _server;

  List<PlusOffer> sells = const [monthly, yearly];

  /// What the person has.
  Checkout has = const NotBought();

  /// How the next window ends, when it is not paid.
  Checkout? ending;

  /// Google Play does not answer.
  bool isSilent = false;

  /// Who pays for which family, as our server knows it.
  final payers = <String, String>{};
  bool renews = true;

  /// Our server says no.
  FakeError? refusal;

  final bought = <(PlusOffer, {String accountId})>[];
  final confirmed = <String>[];
  final _news = StreamController<void>.broadcast();

  /// What the phone has shown our server.
  List<Json> get proofs => [
    for (final request in _server.called(billing)) request.body! as Json,
  ];

  /// Ayşe pays for [family] and everybody knows.
  void isPaidFor(String family) {
    has = Paid(purchaseFor(family, isConfirmed: true));
    payers[family] = _me[family]!;
  }

  /// Money that was on its way has arrived.
  void arrive() {
    has = Paid(purchaseFor(familyId));
    _news.add(null);
  }

  Json planOf(String family) => {
    'plan': payers.containsKey(family) ? 'plus' : 'free',
    'renews': payers.containsKey(family) && renews,
    'buyerId': payers[family],
    'limits': {'historyDays': payers.containsKey(family) ? 30 : 2},
    'canManage': true,
  };

  Json _family() => {
    ...familyJson(),
    'family': {
      'id': familyId,
      'name': familyName,
      'plan': payers.containsKey(familyId) ? 'plus' : 'free',
    },
  };

  Json _onProof(FakeRequest request) {
    if (refusal case final refusal?) throw refusal;
    final body = request.body! as Json;
    final family = body['familyId']! as String;
    payers.removeWhere((_, payer) => _me.containsValue(payer));
    if (body['purchase'] != null) payers[family] = _me[family]!;
    return planOf(family);
  }

  T _answer<T>(T answer) => isSilent ? throw const ShopError() : answer;

  @override
  Stream<void> get news => _news.stream;

  @override
  Future<List<PlusOffer>> offers() async => _answer(sells);

  @override
  Future<Checkout> buy(PlusOffer offer, {required String accountId}) async {
    _answer(null);
    bought.add((offer, accountId: accountId));
    if (ending is NotBought) return const NotBought();
    return has = ending ?? Paid(_purchase(accountId));
  }

  @override
  Future<Checkout> owned() async => _answer(has);

  @override
  Future<void> confirm(PlusPurchase purchase) async {
    _answer(null);
    confirmed.add(purchase.token);
    has = Paid(_purchase(purchase.accountId!, isConfirmed: true));
  }
}

/// Ayşe belongs to two families.
void joinOther(TestApp app) {
  final memberships = [
    membershipJson(),
    {
      'family': {'id': otherId, 'name': 'Demir ailesi', 'plan': 'free'},
      'memberId': _me[otherId],
      'role': 'adult',
    },
  ];
  app.server.answer('GET /me', {
    'user': userJson(),
    'memberships': memberships,
  });
  app.settings
      .set('user.memberships', jsonEncode(listToJson(memberships)))
      .ignore();
}
