import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/modules/modules.dart';

/// How far a purchase on this phone has come that our server does not know of yet.
enum PurchaseStep {
  /// The window of the store was opened. The app may have ended before it closed.
  begun,

  /// The money is still on its way.
  waits,

  /// The store has the money.
  paid,
}

/// What this phone knows of a purchase before our server does.
typedef Purchase = ({PurchaseStep step, Product product});

/// What it costs here. Asks the store again when it is invalidated.
final offerProvider = FutureProvider.autoDispose.family<Offer, Product>((
  ref,
  product,
) {
  final id = ref.watch(licenceProvider.select((licence) => licence?.id));
  if (id == null || id.isEmpty) throw const ShopError(ShopProblem.offline);
  return ref.watch(shopProvider).offer(id, product);
});

/// What this person is offered. Never both, so that nobody has to choose.
final productProvider = Provider<Product>(
  (ref) => ref.watch(paysOnceProvider) ? Product.year : Product.subscription,
);

/// Buys and sees to it that our server hears of it, also when the
/// internet or the app ends in between.
///
/// The app never opens itself because the store says "paid". It asks the server, and
/// `licenceProvider` changes when that says so.
final purchaseProvider = NotifierProvider<PurchaseController, Purchase?>(
  PurchaseController.new,
);

class PurchaseController extends Notifier<Purchase?> {
  static const _key = 'user.purchase';

  /// Paying in cash takes up to three days. Whatever has not arrived by then was given up.
  static const _keeps = Duration(days: 3);

  /// How long the server gets to hear of it from the store.
  static const _pauses = [Duration.zero, _aMoment, _aWhile];
  static const _aMoment = Duration(seconds: 2);
  static const _aWhile = Duration(seconds: 5);

  bool _isInStore = false;
  Timer? _pause;

  Shop get _shop => ref.read(shopProvider);
  LicenceController get _licence => ref.read(licenceProvider.notifier);

  @override
  Purchase? build() {
    ref
      ..onDispose(() => _pause?.cancel())
      ..watch(accountKeyProvider)
      ..listen(licenceProvider, (_, now) {
        if (now?.state == LicenceState.active) unawaited(_set(null));
      });
    onNetworkBack(ref, () => unawaited(follow()));
    return _known();
  }

  /// Opens the window of the store. Throws a [ShopError].
  Future<Checkout> buy(Product product) async {
    final id = _id;
    _isInStore = true;
    await _set((step: PurchaseStep.begun, product: product));
    try {
      return await _keep(await _shop.buy(id, product), product);
    } finally {
      // Without an answer it stays begun: the store may have the money already.
      _isInStore = false;
    }
  }

  /// Looks for what was bought before with the store account of this phone. Throws a
  /// [ShopError].
  Future<Checkout> restore() async =>
      _keep(await _shop.restore(_id), Product.subscription);

  /// The person wants to begin again instead of waiting.
  Future<void> forget() => _set(null);

  /// Asks our server whether it knows by now.
  Future<void> look() async {
    try {
      await _licence.refresh();
    } on ApiError {
      // The next one may arrive.
    }
  }

  /// Goes on with what was begun: at every start, with every return to the page and when
  /// the internet is back. Without anything begun nobody is asked.
  Future<void> follow() async {
    if (_isInStore) return;
    state = _known();
    final id = ref.read(licenceProvider)?.id ?? '';
    if (state == null || id.isEmpty) return;
    try {
      await _shop.report(id);
      await _licence.refresh();
      // The store has nothing either: the window was closed without buying.
      if (state?.step == PurchaseStep.begun) await _set(null);
    } on ShopError {
      // Tried again the next time.
    } on ApiError {
      // The same.
    }
  }

  String get _id {
    final id = ref.read(licenceProvider)?.id ?? '';
    return id.isEmpty ? throw const ShopError(ShopProblem.offline) : id;
  }

  Future<Checkout> _keep(Checkout checkout, Product product) async {
    switch (checkout) {
      case Checkout.paid:
        await _set((step: PurchaseStep.paid, product: product));
        await _confirm();
      case Checkout.waits:
        await _set((step: PurchaseStep.waits, product: product));
      case Checkout.cancelled ||
          Checkout.elsewhere ||
          Checkout.nothing ||
          Checkout.failed:
        await _set(null);
    }
    return checkout;
  }

  Future<void> _confirm() async {
    for (final pause in _pauses) {
      if (pause > Duration.zero) {
        final isOver = Completer<void>();
        _pause = Timer(pause, isOver.complete);
        await isOver.future;
      }
      await look();
      // The server knows.
      if (state == null) return;
    }
  }

  Future<void> _set(Purchase? purchase) async {
    state = purchase;
    final words = switch (purchase) {
      null => null,
      (:final step, :final product) =>
        '${step.name} ${product.name} ${timeToJson(clock.now())}',
    };
    await ref.read(settingsStoreProvider).set(_key, words);
  }

  Purchase? _known() {
    final words = (ref.read(settingsStoreProvider)[_key] ?? '').split(' ');
    if (words case [final name, final what, final time]) {
      final step = PurchaseStep.values.asNameMap()[name];
      final product = Product.values.asNameMap()[what];
      final at = DateTime.tryParse(time);
      if (step == null || product == null || at == null) return null;
      if (clock.now().difference(at) > _keeps) return null;
      return (step: step, product: product);
    }
    return null;
  }
}
