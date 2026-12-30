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
  String? _news;

  /// The state from which it became a paid one before the eyes of the person.
  LicenceState? _openedFrom;
  ApiError? _problem;

  @override
  void initState() {
    super.initState();
    // Whoever comes back from the store may have paid there.
    _lifecycle = AppLifecycleListener(onShow: _follow);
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

  Future<void> _trade(Future<Checkout> Function() trade) async {
    String? news;
    var isElsewhere = false;
    _news = null;
    try {
      final checkout = await trade();
      if (!mounted) return;
      isElsewhere = checkout == Checkout.elsewhere;
      if (checkout == Checkout.nothing) news = context.l10n.licenceNothing;
    } on ShopError catch (e) {
      if (!mounted) return;
      news = e.text(context.l10n);
    }
    setState(() => _news = news);
    if (isElsewhere) unawaited(_showElsewhere());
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
    setState(() => _news = null);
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
      isBuying: _isBuying,
      isRestoring: _isRestoring,
      news: _news,
    );
    // While the button turns, the page stays as it is.
    final shown = _isBuying || _isRestoring ? null : step;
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
