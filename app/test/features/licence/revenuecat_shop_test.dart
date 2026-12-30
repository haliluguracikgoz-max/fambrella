import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:fambrella/features/licence/data/revenuecat_shop.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:purchases_flutter/purchases_flutter.dart';

const _mine = '7b0f3f6e-8d0e-4c55-9d39-2f6f0a9c1e11';
const _theirs = '0d1c8f52-7f0b-4b1b-8a55-5c1f0c9f2b22';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _Plugin plugin;
  late RevenueCatShop shop;

  setUp(() {
    plugin = _Plugin();
    shop = RevenueCatShop('goog_example');
  });

  Matcher fails(ShopProblem problem) =>
      throwsA(isA<ShopError>().having((e) => e.problem, 'problem', problem));

  test('sells the year at the price of the store', () async {
    expect(
      await shop.offer(_mine, Product.subscription),
      const Offer(price: '₺249,99'),
    );
  });

  test('tells RevenueCat the licence and nothing else', () async {
    await shop.offer(_mine, Product.subscription);
    await shop.buy(_mine, Product.subscription);
    await shop.restore(_mine);
    await shop.report(_mine);
    final setup = plugin.arguments('setupPurchases').single as Map;
    expect(setup['appUserId'], _mine);
    expect(setup['shouldShowInAppMessagesAutomatically'], isFalse);
    expect(
      setup['deviceIdentifierCollectionMode'],
      contains('MANUAL_ONLY'),
      reason: 'no identifier of the phone',
    );
    expect(
      plugin.calls
          .where((call) => call.method.startsWith('set'))
          .toSet()
          .map((call) => call.method),
      unorderedEquals(['setLogLevel', 'setupPurchases']),
      reason: 'no name, no address, no attribute',
    );
    expect(
      plugin.calls.map((call) => call.method),
      isNot(contains('collectDeviceIdentifiers')),
    );
  });

  test('another licence signs in instead, and nobody ever signs out', () async {
    await shop.offer(_mine, Product.subscription);
    await shop.offer(_theirs, Product.subscription);
    await shop.offer(_theirs, Product.subscription);
    expect(plugin.arguments('logIn'), [
      {'appUserID': _theirs},
    ]);
    expect(plugin.arguments('setupPurchases'), hasLength(1));
    expect(plugin.arguments('logOut'), isEmpty);
  });

  test('whatever does not last a year is not sold as one', () async {
    plugin.period = 'P1M';
    await expectLater(
      shop.offer(_mine, Product.subscription),
      fails(ShopProblem.silent),
    );
    await expectLater(
      shop.buy(_mine, Product.subscription),
      fails(ShopProblem.silent),
    );
    expect(plugin.arguments('purchasePackage'), isEmpty);
  });

  test('nothing is for sale before it is set up', () async {
    plugin.sells = false;
    await expectLater(
      shop.offer(_mine, Product.subscription),
      fails(ShopProblem.silent),
    );
  });

  group('the single year', () {
    test('is the package that does not renew itself', () async {
      expect(
        await shop.offer(_mine, Product.year),
        const Offer(price: '₺259,99'),
      );
      expect(await shop.buy(_mine, Product.year), Checkout.paid);
      expect(
        (plugin.arguments('purchasePackage').single
            as Map)['packageIdentifier'],
        'year',
      );
    });

    test('is not sold when the store would renew it', () async {
      plugin.yearPeriod = 'P1Y';
      await expectLater(
        shop.buy(_mine, Product.year),
        fails(ShopProblem.silent),
      );
      expect(plugin.arguments('purchasePackage'), isEmpty);
    });

    test('waits while the last one is not final yet', () async {
      plugin.refusals['purchasePackage'] =
          PurchasesErrorCode.productAlreadyPurchasedError;
      expect(await shop.buy(_mine, Product.year), Checkout.waits);
      expect(plugin.arguments('restorePurchases'), isEmpty);
    });
  });

  group('buying', () {
    test('goes through', () async {
      expect(await shop.buy(_mine, Product.subscription), Checkout.paid);
      expect(
        (plugin.arguments('purchasePackage').single
            as Map)['packageIdentifier'],
        r'$rc_annual',
      );
    });

    for (final (code, checkout) in [
      (PurchasesErrorCode.purchaseCancelledError, Checkout.cancelled),
      (PurchasesErrorCode.paymentPendingError, Checkout.waits),
      (PurchasesErrorCode.receiptAlreadyInUseError, Checkout.elsewhere),
      (
        PurchasesErrorCode.receiptInUseByOtherSubscriberError,
        Checkout.elsewhere,
      ),
      (PurchasesErrorCode.purchaseBelongsToOtherUser, Checkout.elsewhere),
      (PurchasesErrorCode.storeProblemError, Checkout.failed),
      (PurchasesErrorCode.purchaseInvalidError, Checkout.failed),
      (PurchasesErrorCode.testStoreSimulatedPurchaseError, Checkout.failed),
    ]) {
      test('${code.name} means ${checkout.name}', () async {
        plugin.refusals['purchasePackage'] = code;
        expect(await shop.buy(_mine, Product.subscription), checkout);
      });
    }

    test('what is bought already is found, or belongs to somebody', () async {
      plugin.refusals['purchasePackage'] =
          PurchasesErrorCode.productAlreadyPurchasedError;
      plugin.hasBought = true;
      expect(await shop.buy(_mine, Product.subscription), Checkout.paid);
      plugin.refusals['restorePurchases'] =
          PurchasesErrorCode.receiptAlreadyInUseError;
      expect(await shop.buy(_mine, Product.subscription), Checkout.elsewhere);
    });

    for (final (code, problem) in [
      (PurchasesErrorCode.networkError, ShopProblem.offline),
      (PurchasesErrorCode.offlineConnectionError, ShopProblem.offline),
      (PurchasesErrorCode.purchaseNotAllowedError, ShopProblem.noStore),
      // The money may be gone, so nobody says "no".
      (PurchasesErrorCode.unknownBackendError, ShopProblem.silent),
    ]) {
      test('${code.name} is a problem of the kind ${problem.name}', () async {
        plugin.refusals['purchasePackage'] = code;
        await expectLater(
          shop.buy(_mine, Product.subscription),
          fails(problem),
        );
      });
    }

    test('a phone without the store says so', () async {
      plugin
        ..hasStore = false
        ..refusals['getOfferings'] = PurchasesErrorCode.storeProblemError;
      await expectLater(
        shop.offer(_mine, Product.subscription),
        fails(ShopProblem.noStore),
      );
    });
  });

  test('restoring finds it or finds nothing', () async {
    expect(await shop.restore(_mine), Checkout.nothing);
    plugin.hasBought = true;
    expect(await shop.restore(_mine), Checkout.paid);
  });

  test('a store that never answers is not waited for', () {
    fakeAsync((time) {
      plugin.isStuck = true;
      final shop = RevenueCatShop('goog_example');
      Object? error;
      unawaited(
        shop
            .offer(_mine, Product.subscription)
            .then((_) {}, onError: (Object e) => error = e),
      );
      time.elapse(const Duration(seconds: 31));
      expect(error, isA<ShopError>());
    });
  });

  test('one question after the other', () async {
    await Future.wait([
      shop.offer(_mine, Product.subscription),
      shop.offer(_theirs, Product.subscription),
    ]);
    expect(plugin.calls.map((call) => call.method), [
      'isConfigured',
      'setLogLevel',
      'setupPurchases',
      'getOfferings',
      'isConfigured',
      'logIn',
      'getOfferings',
    ]);
  });

  test('a key of the Test Store never works in a released app', () {
    expect(mayUseShopKey('', isRelease: false), isFalse);
    expect(mayUseShopKey('test_example', isRelease: false), isTrue);
    expect(mayUseShopKey('test_example', isRelease: true), isFalse);
    expect(mayUseShopKey('goog_example', isRelease: true), isTrue);
  });
}

/// The phone's half of `purchases_flutter`.
class _Plugin {
  _Plugin() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('purchases_flutter'),
          _answer,
        );
  }

  final calls = <MethodCall>[];
  final refusals = <String, PurchasesErrorCode>{};
  bool sells = true;
  bool hasStore = true;
  bool hasBought = false;
  bool isStuck = false;
  String period = 'P1Y';
  String? yearPeriod;
  bool _isConfigured = false;

  List<Object?> arguments(String method) => [
    for (final call in calls)
      if (call.method == method) call.arguments,
  ];

  Future<Object?> _answer(MethodCall call) async {
    if (isStuck) return Completer<Object?>().future;
    if (refusals[call.method] case final code?) {
      calls.add(call);
      throw PlatformException(code: '${code.index}');
    }
    // Only asked to choose between no store and a silent one.
    if (call.method != 'canMakePayments') calls.add(call);
    return switch (call.method) {
      'isConfigured' => _isConfigured,
      'setupPurchases' => _setUp(),
      'canMakePayments' => hasStore,
      'getOfferings' => {
        'all': {if (sells) 'default': _offering},
        'current': null,
      },
      'logIn' => {'customerInfo': _customer, 'created': false},
      'purchasePackage' => {
        'customerInfo': _customer,
        'transaction': {
          'transactionIdentifier': 'GPA.1',
          'productIdentifier': 'fambrella_yearly',
          'purchaseDate': _today,
        },
      },
      'restorePurchases' || 'syncPurchasesForResult' => _customer,
      _ => null,
    };
  }

  Object? _setUp() {
    _isConfigured = true;
    return null;
  }

  static const _today = '2026-12-30T06:41:00Z';

  Map<String, Object?> get _package => {
    'identifier': r'$rc_annual',
    'packageType': 'ANNUAL',
    'presentedOfferingContext': {'offeringIdentifier': 'default'},
    'product': {
      'identifier': 'fambrella_yearly:yearly',
      'description': '',
      'title': 'Fambrella',
      'price': 249.99,
      'priceString': '₺249,99',
      'currencyCode': 'TRY',
      'productCategory': 'SUBSCRIPTION',
      'subscriptionPeriod': period,
    },
  };

  Map<String, Object?> get _year => {
    'identifier': 'year',
    'packageType': 'CUSTOM',
    'presentedOfferingContext': {'offeringIdentifier': 'default'},
    'product': {
      'identifier': 'fambrella_year',
      'description': '',
      'title': 'Fambrella',
      'price': 259.99,
      'priceString': '₺259,99',
      'currencyCode': 'TRY',
      'productCategory': 'NON_SUBSCRIPTION',
      'subscriptionPeriod': yearPeriod,
    },
  };

  Map<String, Object?> get _offering => {
    'identifier': 'default',
    'serverDescription': '',
    'metadata': <String, Object>{},
    'availablePackages': [_package, _year],
    'annual': _package,
  };

  Map<String, Object?> get _customer {
    final full = {
      'full': {
        'identifier': 'full',
        'isActive': true,
        'willRenew': true,
        'latestPurchaseDate': _today,
        'originalPurchaseDate': _today,
        'productIdentifier': 'fambrella_yearly',
        'isSandbox': true,
        'store': 'PLAY_STORE',
        'periodType': 'NORMAL',
        'ownershipType': 'PURCHASED',
        'verification': 'NOT_REQUESTED',
      },
    };
    return {
      'entitlements': {
        'all': hasBought ? full : <String, Object?>{},
        'active': hasBought ? full : <String, Object?>{},
        'verification': 'NOT_REQUESTED',
      },
      'allPurchaseDates': <String, Object?>{},
      'activeSubscriptions': <String>[],
      'allPurchasedProductIdentifiers': <String>[],
      'nonSubscriptionTransactions': <Object>[],
      'firstSeen': _today,
      'originalAppUserId': _mine,
      'allExpirationDates': <String, Object?>{},
      'requestDate': _today,
    };
  }
}
