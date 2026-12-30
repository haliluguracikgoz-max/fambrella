import 'dart:async';
import 'dart:convert';

import 'package:collection/collection.dart';
import 'package:crypto/crypto.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What this phone knows about the money of the person who uses it.
@immutable
sealed class Payment {
  const Payment();
}

final class NothingPaid extends Payment {
  const NothingPaid({this.refusal});

  /// Somebody has paid, but our server does not accept it.
  final ApiError? refusal;
}

/// Still on its way, for example because somebody pays in cash.
final class MoneyOnItsWay extends Payment {
  const MoneyOnItsWay();
}

/// Google Play has the money. Our server may not know yet.
final class PaidFor extends Payment {
  const PaidFor(this.familyId, this.purchase);

  /// Null when it is none of the person's families.
  final String? familyId;
  final PlusPurchase purchase;
}

/// What Google Play keeps with a purchase, so that it can be told for which family it
/// was made. Nobody can read the family out of it.
String accountOf(String familyId) =>
    sha256.convert(utf8.encode(familyId)).toString();

/// Shows our server what somebody has paid: after buying, at every start and once a day.
///
/// The server knows Google only through this phone. A purchase stays unconfirmed until
/// it has said yes, and Google Play offers it again as long as it is unconfirmed, so
/// nothing is lost when the internet or the app ends in between.
final paymentProvider = NotifierProvider<PaymentNotifier, Payment>(
  PaymentNotifier.new,
);

class PaymentNotifier extends Notifier<Payment> {
  /// This phone has shown our server a purchase.
  static const _shownKey = 'user.plusShown';

  Future<void> _turn = Future.value();
  bool _isPlanned = false;
  bool _isUnfinished = false;

  Shop get _shop => ref.read(shopProvider);
  SettingsStore get _settings => ref.read(settingsStoreProvider);

  @override
  Payment build() {
    ref
      ..listen(accountKeyProvider, (_, _) => state = const NothingPaid())
      ..listen(dayProvider, (_, _) => unawaited(check()));
    onNetworkBack(ref, () {
      if (_isUnfinished) unawaited(check());
    });
    final news = ref.watch(shopProvider).news.listen((_) => unawaited(check()));
    ref.onDispose(news.cancel);
    return const NothingPaid();
  }

  /// Asks Google Play what the person has and passes it on. Whatever fails is tried again
  /// by itself.
  Future<void> check() async {
    if (_isPlanned || ref.read(familiesToPayForProvider).isEmpty) return;
    _isPlanned = true;
    await _inTurn(() async {
      _isPlanned = false;
      _isUnfinished = false;
      try {
        await _follow(await _shop.owned());
      } on ShopError {
        _isUnfinished = true;
      }
    });
  }

  /// Opens the window of Google Play for the family with [familyId]. Throws a [ShopError].
  Future<void> buy(PlusOffer offer, {required String familyId}) async {
    final checkout = await _shop.buy(offer, accountId: accountOf(familyId));
    // Closing the window says nothing about what somebody has already.
    if (checkout is! NotBought) await _inTurn(() => _follow(checkout));
  }

  /// Takes the subscription to the family with [familyId]. The other one loses it. Throws
  /// an [ApiError].
  Future<void> move(PlusPurchase purchase, String familyId) =>
      _inTurn(() async {
        await _show(purchase, familyId);
        state = PaidFor(familyId, purchase);
      });

  /// One after the other, so that an old answer never covers a newer one.
  Future<void> _inTurn(Future<void> Function() work) {
    final done = _turn.then((_) => work());
    _turn = done.then((_) {}, onError: (_) {});
    return done;
  }

  Future<void> _follow(Checkout checkout) async {
    switch (checkout) {
      case Paid(:final purchase):
        await _prove(purchase);
      case PaymentWaits():
        state = const MoneyOnItsWay();
      case NotBought():
        state = const NothingPaid();
        await _end();
    }
  }

  Future<void> _prove(PlusPurchase purchase) async {
    var familyId = ref
        .read(familiesToPayForProvider)
        .firstWhereOrNull((f) => accountOf(f.familyId) == purchase.accountId)
        ?.familyId;
    try {
      // The buyer may have moved it since.
      if (purchase.isConfirmed) {
        familyId = (await findMyPlus(ref))?.familyId ?? familyId;
      }
      if (familyId != null) await _show(purchase, familyId);
      state = PaidFor(familyId, purchase);
    } on ApiError catch (e) {
      final isNo =
          e.status != null &&
          !e.isTemporary &&
          e.code != ApiErrorCode.unauthorized;
      _isUnfinished = !isNo;
      state = isNo ? NothingPaid(refusal: e) : PaidFor(familyId, purchase);
    }
  }

  /// Google Play has nothing any more. Only a phone that has shown something before may
  /// say so: on a second one the same person can use another Google account.
  Future<void> _end() async {
    if (_settings[_shownKey] == null) return;
    try {
      final mine = await findMyPlus(ref);
      if (mine != null) await _tell(mine.familyId, {'purchase': null});
      await _settings.set(_shownKey, null);
    } on ApiError {
      _isUnfinished = true;
    }
  }

  Future<void> _show(PlusPurchase purchase, String familyId) async {
    await _tell(familyId, {
      'purchase': purchase.text,
      'signature': purchase.signature,
    });
    await _settings.set(_shownKey, 'yes');
    if (!purchase.isConfirmed) await quietly(() => _shop.confirm(purchase));
  }

  Future<void> _tell(String familyId, Json proof) async {
    await ref
        .read(apiProvider)
        .sendNow(
          'POST',
          '/billing/google',
          body: {'familyId': familyId, ...proof},
        );
    if (familyId != ref.read(activeFamilyProvider)) return;
    ref.invalidate(planProvider);
    await ref.read(familyProvider.notifier).refresh();
  }
}
