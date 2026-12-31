import 'dart:async';

import 'package:fambrella/features/licence/data/purchase.dart';
import 'package:fambrella/features/licence/data/shop.dart';
import 'package:fambrella/features/licence/ui/closed_page.dart';
import 'package:fambrella/features/licence/ui/desk.dart';
import 'package:fambrella/features/licence/ui/licence_words.dart';
import 'package:fambrella/features/licence/ui/open_pages.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The one page about the subscription, in the form that fits: the free days, paid, or
/// neither. When it is neither, the app begins here.
class LicencePage extends ConsumerStatefulWidget {
  const LicencePage({super.key});

  @override
  ConsumerState<LicencePage> createState() => _LicencePageState();
}

class _LicencePageState extends ConsumerState<LicencePage> {
  late final AppLifecycleListener _lifecycle;
  bool _isBuying = false;
  bool _isRestoring = false;
  bool _isAskingAgain = false;

  /// How the last try ended, until the next one: a [Checkout] or a [ShopError].
  Object? _ended;

  /// The state from which it was paid or opened again before the eyes of the person.
  LicenceState? _openedFrom;
  ApiError? _problem;

  @override
  void initState() {
    super.initState();
    // Whoever comes back from the store may have paid there.
    _lifecycle = AppLifecycleListener(onShow: _lookAgain);
    ref.listenManual(licenceProvider, (before, now) {
      if (before == null || now == null || !now.isOpen) return;
      final isPaid =
          now.state == LicenceState.active &&
          before.state != LicenceState.active;
      if (isPaid || !before.isOpen) {
        setState(() => _openedFrom = before.state);
      }
    });
    ref.listenManual(networkProvider, (before, now) {
      if (before?.valueOrNull == false && now.valueOrNull == true) {
        _backOnline();
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _follow();
      if (ref.read(licenceProvider) == null) unawaited(_ask());
    });
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  void _lookAgain() {
    _follow();
    _askForPriceAgain();
  }

  /// A purchase that was begun goes on by itself, see `purchaseProvider`.
  void _backOnline() {
    if (_ended case ShopError(problem: ShopProblem.offline)) {
      setState(() => _ended = null);
    }
    _askForPriceAgain();
  }

  void _askForPriceAgain() {
    final offer = offerProvider(ref.read(productProvider));
    if (ref.read(offer).hasError) ref.invalidate(offer);
  }

  void _follow() => unawaited(ref.read(purchaseProvider.notifier).follow());

  Future<void> _ask() async {
    setState(() => _problem = null);
    final licence = ref.read(licenceProvider.notifier);
    await licence.ask();
    if (!mounted || ref.read(licenceProvider) != null) return;
    setState(() => _problem = const ApiError.offline());
  }

  Future<void> _buy(Product product) async {
    setState(() => _isBuying = true);
    await _trade(() => ref.read(purchaseProvider.notifier).buy(product));
    if (mounted) setState(() => _isBuying = false);
  }

  Future<void> _restore() async {
    setState(() => _isRestoring = true);
    await _trade(ref.read(purchaseProvider.notifier).restore);
    if (mounted) setState(() => _isRestoring = false);
  }

  Future<void> _askAgain() async {
    setState(() => _isAskingAgain = true);
    await ref.read(purchaseProvider.notifier).follow();
    if (mounted) setState(() => _isAskingAgain = false);
  }

  Future<void> _trade(Future<Checkout> Function() trade) async {
    setState(() => _ended = null);
    try {
      final checkout = await trade();
      if (!mounted) return;
      if (checkout == Checkout.elsewhere) unawaited(_showElsewhere());
      setState(() => _ended = checkout);
    } on ShopError catch (e) {
      if (mounted) setState(() => _ended = e);
    }
  }

  /// One account of the store has one subscription. Whoever sees this mostly pays for
  /// somebody of the family, and that works with a single year.
  Future<void> _showElsewhere() async {
    final l10n = context.l10n;
    final mail = context.format.address(ref.read(userProvider)?.email ?? '');
    final year = await _priceOfYear();
    if (!mounted || !context.isInFront) return;
    final signsIn = await showFbSheet<bool>(
      context,
      builder: (context) => FbSheet(
        title: l10n.licenceOtherTitle,
        message: year == null
            ? l10n.licenceOtherLine(mail: mail)
            : l10n.licenceOtherOnce(
                mail: mail,
                price: context.format.isolate(year),
              ),
        actions: [
          FbButton(
            l10n.licenceOtherSignIn,
            onPressed: () => Navigator.of(context).pop(true),
          ),
          FbButton.quiet(
            year == null ? l10n.licenceOtherStore : l10n.licenceOtherPay,
            expand: true,
            onPressed: () => Navigator.of(context).pop(false),
          ),
        ],
        children: const [],
      ),
    );
    if (!mounted || signsIn == null) return;
    if (signsIn) {
      final session = ref.read(sessionProvider.notifier);
      if (await askToSignOut(context, ref)) await session.signOut();
      return;
    }
    if (year != null) return _buy(Product.year);
    final isOpen = await ref.read(openOutsideProvider)(
      Uri.https('play.google.com', '/store'),
    );
    if (!isOpen && mounted) showFbToast(context, l10n.licenceSilent);
  }

  /// Null when the store does not say. Then only the other account is left.
  Future<String?> _priceOfYear() async {
    try {
      return (await ref.read(offerProvider(Product.year).future)).price;
    } on ShopError {
      return null;
    }
  }

  Future<void> _retry() async {
    setState(() => _ended = null);
    // It was closed without a word about whose licence it is.
    if (ref.read(licenceProvider)?.id.isEmpty ?? true) {
      await ref.read(licenceProvider.notifier).ask();
    }
    if (mounted) ref.invalidate(offerProvider(ref.read(productProvider)));
  }

  @override
  Widget build(BuildContext context) {
    final licence = ref.watch(licenceProvider);
    return AnimatedSwitcher(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      child: KeyedSubtree(
        key: ValueKey((licence?.state, _openedFrom)),
        child: licence == null ? _unknown() : _form(licence),
      ),
    );
  }

  /// Nobody has told this phone yet.
  Widget _unknown() => FbPage(
    body: FbData<void>(
      value: _problem == null
          ? const AsyncLoading()
          : AsyncError(_problem!, StackTrace.empty),
      onRetry: _ask,
      builder: (_, _) => const SizedBox.shrink(),
    ),
  );

  Widget _form(Licence licence) {
    final wasClosed = _openedFrom == LicenceState.ended;
    if (wasClosed && licence.isOpen ||
        _openedFrom != null && licence.state == LicenceState.active) {
      return OpenedPage(licence, wasClosed: wasClosed);
    }
    // Nothing is for sale, so the store need not be asked.
    if (licence.state == LicenceState.active && !licence.isYearNearlyOver) {
      return ActivePage(licence);
    }
    final product = ref.watch(productProvider);
    final purchase = ref.watch(purchaseProvider);
    final desk = Desk(
      product: product,
      offer: ref.watch(offerProvider(product)),
      onBuy: () => unawaited(_buy(product)),
      onRestore: () => unawaited(_restore()),
      onRetry: () => unawaited(_retry()),
      onPayOtherwise: () =>
          unawaited(ref.read(purchaseProvider.notifier).forget()),
      onAskAgain: () => unawaited(_askAgain()),
      onLook: () => unawaited(ref.read(purchaseProvider.notifier).look()),
      trouble: switch (_ended) {
        final Checkout checkout => checkout.trouble(context.l10n),
        final ShopError error => error.text(context.l10n, product),
        _ => null,
      },
      isBuying: _isBuying,
      isRestoring: _isRestoring,
      isAskingAgain: _isAskingAgain,
    );
    // While a button turns, the page stays as it is.
    final isOnItsWay = purchase?.step != PurchaseStep.begun && !desk.isBusy;
    final shown = isOnItsWay ? purchase : null;
    return switch (licence.state) {
      LicenceState.active => ActivePage(licence, desk: desk, purchase: shown),
      LicenceState.trial => TrialPage(licence, desk, purchase: shown),
      _ when ref.watch(simpleModeProvider) => BigClosedPage(
        licence,
        desk,
        purchase: shown,
      ),
      _ => ClosedPage(licence, desk, purchase: shown),
    };
  }
}
