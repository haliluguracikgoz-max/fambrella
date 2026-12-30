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

/// What the subscription costs here. Asks the store again when it is invalidated.
final offerProvider = FutureProvider.autoDispose<Offer>((ref) {
  final id = ref.watch(licenceProvider.select((licence) => licence?.id));
  if (id == null || id.isEmpty) throw const ShopError(ShopProblem.offline);
  return ref.watch(shopProvider).offer(id);
});

/// Buys the subscription and sees to it that our server hears of it, also when the
/// internet or the app ends in between.
///
/// The app never opens itself because the store says "paid". It asks the server, and
/// `licenceProvider` changes when that says so.
final purchaseProvider = NotifierProvider<PurchaseController, PurchaseStep?>(
  PurchaseController.new,
);

class PurchaseController extends Notifier<PurchaseStep?> {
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
  PurchaseStep? build() {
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
  Future<Checkout> buy() async {
    final id = _id;
    _isInStore = true;
    await _set(PurchaseStep.begun);
    try {
      return await _keep(await _shop.buy(id));
    } on ShopError {
      await _set(null);
      rethrow;
    } finally {
      _isInStore = false;
    }
  }

  /// Looks for what was bought before with the store account of this phone. Throws a
  /// [ShopError].
  Future<Checkout> restore() async => _keep(await _shop.restore(_id));

  /// The person wants to pay in another way than the one that is still on its way.
  Future<void> forget() => _set(null);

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
      if (state == PurchaseStep.begun) await _set(null);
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

  Future<Checkout> _keep(Checkout checkout) async {
    switch (checkout) {
      case Checkout.paid:
        await _set(PurchaseStep.paid);
        await _confirm();
      case Checkout.waits:
        await _set(PurchaseStep.waits);
      case Checkout.cancelled || Checkout.elsewhere || Checkout.nothing:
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
      try {
        await _licence.refresh();
      } on ApiError {
        // The next one may arrive.
      }
      // The server knows.
      if (state == null) return;
    }
  }

  Future<void> _set(PurchaseStep? step) async {
    state = step;
    await ref
        .read(settingsStoreProvider)
        .set(
          _key,
          step == null ? null : '${step.name} ${timeToJson(clock.now())}',
        );
  }

  PurchaseStep? _known() {
    final [name, ...rest] = (ref.read(settingsStoreProvider)[_key] ?? '').split(
      ' ',
    );
    final at = DateTime.tryParse(rest.firstOrNull ?? '');
    if (at == null || clock.now().difference(at) > _keeps) return null;
    return PurchaseStep.values.asNameMap()[name];
  }
}
