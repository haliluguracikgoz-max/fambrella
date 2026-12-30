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

  /// The state from which it became a paid one before the eyes of the person.
  LicenceState? _openedFrom;
  ApiError? _problem;

  @override
  void initState() {
    super.initState();
    // Whoever comes back from the store may have paid there.
    _lifecycle = AppLifecycleListener(onShow: _lookAgain);
    ref.listenManual(licenceProvider, (before, now) {
      if (now?.state == LicenceState.active &&
          before != null &&
          before.state != LicenceState.active) {
        setState(() => _openedFrom = before.state);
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
    if (ref.read(offerProvider).hasError) ref.invalidate(offerProvider);
  }

  void _follow() => unawaited(ref.read(purchaseProvider.notifier).follow());

  Future<void> _ask() async {
    setState(() => _problem = null);
    final licence = ref.read(licenceProvider.notifier);
    await licence.ask();
    if (!mounted || ref.read(licenceProvider) != null) return;
    setState(() => _problem = const ApiError.offline());
  }

  Future<void> _buy() async {
    setState(() => _isBuying = true);
    await _trade(ref.read(purchaseProvider.notifier).buy);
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
    try {
      final checkout = await trade();
      if (!mounted) return;
      if (checkout == Checkout.elsewhere) unawaited(_showElsewhere());
      if (checkout == Checkout.nothing) {
        showFbToast(context, context.l10n.licenceNothing);
      }
    } on ShopError catch (e) {
      if (mounted) showFbToast(context, e.text(context.l10n));
    }
  }

  /// One account of the store pays for one e-mail. There are two ways out.
  Future<void> _showElsewhere() async {
    final l10n = context.l10n;
    final mail = ref.read(userProvider)?.email ?? '';
    final signsIn = await showFbSheet<bool>(
      context,
      builder: (context) => FbSheet(
        title: l10n.licenceOtherTitle,
        message: l10n.licenceOtherLine(mail: context.format.isolate(mail)),
        actions: [
          FbButton(
            l10n.licenceOtherSignIn,
            onPressed: () => Navigator.of(context).pop(true),
          ),
          FbButton.quiet(
            l10n.licenceOtherStore,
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
    final isOpen = await ref.read(openOutsideProvider)(
      Uri.https('play.google.com', '/store'),
    );
    if (!isOpen && mounted) showFbToast(context, l10n.licenceSilent);
  }

  Future<void> _retry() async {
    // It was closed without a word about whose licence it is.
    if (ref.read(licenceProvider)?.id.isEmpty ?? true) {
      await ref.read(licenceProvider.notifier).ask();
    }
    if (mounted) ref.invalidate(offerProvider);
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
    if (licence.state == LicenceState.active) {
      return switch (_openedFrom) {
        null => ActivePage(licence),
        final from => OpenedPage(
          licence,
          wasClosed: from == LicenceState.ended,
        ),
      };
    }
    final step = ref.watch(purchaseProvider);
    final desk = Desk(
      offer: ref.watch(offerProvider),
      onBuy: () => unawaited(_buy()),
      onRestore: () => unawaited(_restore()),
      onRetry: () => unawaited(_retry()),
      onPayOtherwise: () =>
          unawaited(ref.read(purchaseProvider.notifier).forget()),
      onAskAgain: () => unawaited(_askAgain()),
      isBuying: _isBuying,
      isRestoring: _isRestoring,
      isAskingAgain: _isAskingAgain,
    );
    // While a button turns, the page stays as it is.
    final isOnItsWay = step != PurchaseStep.begun && !desk.isBusy;
    final shown = isOnItsWay ? step : null;
    return switch (licence.state) {
      LicenceState.trial => TrialPage(licence, desk, step: shown),
      _ when ref.watch(simpleModeProvider) => BigClosedPage(
        licence,
        desk,
        step: shown,
      ),
      _ => ClosedPage(licence, desk, step: shown),
    };
  }
}
