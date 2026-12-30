import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/health_links.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whether we may store anything about the health of this person. Asked once, before the
/// first thing is entered or when somebody else has entered something for them. Closes
/// with true after a yes.
///
/// Opened again later, from "Gizlilik ve verilerim", it has the same words, the day they
/// agreed, and the way back.
class ConsentScreen extends ConsumerStatefulWidget {
  const ConsentScreen({super.key});

  @override
  ConsumerState<ConsentScreen> createState() => _ConsentScreenState();
}

class _ConsentScreenState extends ConsumerState<ConsentScreen> {
  static final _agrees = userProvider.select(
    (user) => user?.agreesTo(ConsentKind.health) ?? false,
  );

  /// The page stays what it was when it opened, also while it closes.
  late final Consent? _given = ref.read(_agrees)
      ? ref.read(userProvider)!.consents[ConsentKind.health]
      : null;

  /// Who has entered something for me. Stays when the answer has cleared it.
  Asked? _asked;

  /// What the phone remembers of the card may be older than what somebody has just
  /// entered, so the page waits for the answer of the server, but not for long.
  static const _longest = Duration(seconds: 1);
  final _openedAt = clock.now();
  late final bool _isUpToDate;
  Timer? _patience;

  bool _isBusy = false;
  ApiError? _error;

  /// With the big buttons nobody agrees to what they have not seen: the yes comes once
  /// the last word was in sight.
  final _scroll = ScrollController();
  bool _isShown = false;
  bool _hasSeenAll = false;
  int _steps = 0;

  @override
  void initState() {
    super.initState();
    final me = ref.read(meProvider)?.id;
    // Another page is showing it, so it hears of every change.
    _isUpToDate = me != null && ref.read(healthCardProvider(me)).hasValue;
    if (_given == null) {
      _patience = Timer(_longest, () => setState(() => _patience = null));
    }
  }

  @override
  void dispose() {
    _patience?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  bool _look() {
    if (mounted &&
        _isShown &&
        !_hasSeenAll &&
        _scroll.hasClients &&
        _scroll.position.extentAfter <= 1) {
      setState(() => _hasSeenAll = true);
    }
    return false;
  }

  /// The last lines seen stay on the page.
  void _goOn() {
    final position = _scroll.position;
    final to = math.min(
      position.pixels + position.viewportDimension * 0.75,
      position.maxScrollExtent,
    );
    setState(() => _steps++);
    if (context.reduceMotion) return position.jumpTo(to);
    unawaited(
      position.animateTo(to, duration: FbMotion.turn, curve: Curves.easeInOut),
    );
  }

  bool _isKnown(AsyncValue<Cached<HealthCard>>? card) =>
      _isUpToDate ||
      _asked != null ||
      _patience == null ||
      card != null &&
          (card.hasError ||
              switch (card.valueOrNull) {
                final cached? =>
                  cached.isOffline || !cached.at.isBefore(_openedAt),
                null => false,
              });

  Future<void> _answer({required bool given}) async {
    setState(() {
      _isBusy = true;
      _error = null;
    });
    try {
      await ref
          .read(sessionProvider.notifier)
          .answerConsent(ConsentKind.health, given: given);
    } on ApiError catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  Future<void> _takeBack() async {
    final l10n = context.l10n;
    final sure = await confirmFb(
      context,
      title: l10n.healthBackAsk,
      message: l10n.healthBackMeans,
      action: l10n.healthBackDo,
      destructive: true,
    );
    if (sure && mounted) await _answer(given: false);
  }

  /// What was entered for them waits as long as they like. Whoever does not want it at
  /// all says so here.
  void _later() {
    final asked = _asked;
    final by = asked == null ? null : ref.read(memberProvider(asked.by));
    if (by != null) {
      final navigator = Navigator.of(context, rootNavigator: true);
      final session = ref.read(sessionProvider.notifier);
      showFbToast(
        context,
        context.l10n.healthWaits(what: asked!.what.name),
        actionLabel: context.l10n.coreDelete,
        onAction: () => unawaited(_refuse(navigator, session, by: by.name)),
      );
    }
    _close(agreed: false);
  }

  /// The page is gone by now.
  static Future<void> _refuse(
    NavigatorState navigator,
    SessionController session, {
    required String by,
  }) async {
    final l10n = navigator.context.l10n;
    final sure = await confirmFb(
      navigator.context,
      title: l10n.healthRefuse,
      message: l10n.healthRefuseMeans(
        name: navigator.context.format.isolate(by),
      ),
      action: l10n.coreDelete,
      destructive: true,
    );
    if (!sure) return;
    try {
      await session.answerConsent(ConsentKind.health, given: false);
    } on ApiError catch (error) {
      if (navigator.mounted) showFbToast(navigator.context, error.text(l10n));
    }
  }

  /// Also when the answer was given on another phone.
  void _close({required bool agreed}) {
    final router = GoRouter.of(context);
    if (router.canPop()) {
      router.pop(agreed);
    } else {
      router.go(Links.home);
    }
    final asked = _asked;
    if (!agreed || asked == null) return;
    // From a notification: now they see what was entered for them.
    final now = router.state.uri.path;
    final hasBigButtons = now == Links.simple;
    if (!hasBigButtons && !Links.isTab(now)) return;
    switch (asked.what) {
      case AskedWhat.medicine:
        unawaited(router.push(HealthLinks.medicines));
      case AskedWhat.card when !hasBigButtons:
        unawaited(router.push(Links.health));
      case AskedWhat.card:
        // With the big buttons there is no page for it.
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    ref.listen(_agrees, (_, agrees) {
      if (agrees == (_given != null)) return;
      // The pages below read what is changing at this very moment, and above it may lie
      // the own SOS.
      openByItself(GoRouter.of(context), () {
        if (!context.mounted) return;
        if (!agrees) showFbToast(context, l10n.healthBackDone);
        _close(agreed: agrees);
      });
    });

    final given = _given;
    if (given != null) {
      return FbPage(
        body: _Words(given: given.at),
        bottom: _Answer(
          error: _error,
          child: FbButton.destructive(
            l10n.healthBack,
            expand: true,
            busy: _isBusy,
            onPressed: () => unawaited(_takeBack()),
          ),
        ),
      );
    }

    final family = ref.watch(familyNowProvider);
    final card = family == null
        ? null
        : ref.watch(healthCardProvider(family.myId));
    final asked = _asked ??= card?.valueOrNull?.value.asked;
    final by = asked == null ? null : family?.member(asked.by);
    final isKnown = _isKnown(card);
    final hasBigButtons = ref.watch(simpleModeProvider);
    if (isKnown && !_isShown) {
      _isShown = true;
      // Everything may stand on the page already.
      WidgetsBinding.instance.addPostFrameCallback((_) => _look());
    }
    final page = FbPage(
      controller: _scroll,
      hasBack: false,
      body: _Appearing(
        isThere: isKnown,
        child: _Words(
          asked: by == null ? null : (by, asked!.what),
          isSmall: hasBigButtons,
        ),
      ),
      bottom: _Appearing(
        isThere: isKnown,
        child: _Answer(
          error: _error,
          child: hasBigButtons
              ? Column(
                  spacing: 12,
                  children: [
                    if (_hasSeenAll)
                      FbSteady(
                        key: const ValueKey('yes'),
                        child: FbButton(
                          l10n.healthAgree,
                          tall: true,
                          busy: _isBusy,
                          onPressed: () => unawaited(_answer(given: true)),
                        ),
                      )
                    else
                      FbSteady.after(
                        _steps,
                        key: const ValueKey('more'),
                        child: FbButton(
                          l10n.simpleMore,
                          icon: FbIcons.arrowDown,
                          tall: true,
                          onPressed: _goOn,
                        ),
                      ),
                    FbButton.outline(
                      l10n.coreNotNow,
                      tall: true,
                      onPressed: _isBusy ? null : _later,
                    ),
                  ],
                )
              : FbAnswers(
                  no: l10n.coreNotNow,
                  onNo: _later,
                  yes: l10n.healthAgree,
                  onYes: () => unawaited(_answer(given: true)),
                  busy: _isBusy,
                ),
        ),
      ),
    );
    return NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => n.depth == 0 && _look(),
      child: NotificationListener<ScrollUpdateNotification>(
        onNotification: (n) => n.depth == 0 && _look(),
        child: page,
      ),
    );
  }
}

/// Keeps its place from the beginning.
class _Appearing extends StatelessWidget {
  const _Appearing({required this.isThere, required this.child});

  final bool isThere;
  final Widget child;

  @override
  Widget build(BuildContext context) => IgnorePointer(
    ignoring: !isThere,
    child: AnimatedOpacity(
      opacity: isThere ? 1 : 0,
      duration: FbMotion.fast,
      child: child,
    ),
  );
}

/// The buttons, and above them why it did not work.
class _Answer extends StatelessWidget {
  const _Answer({required this.error, required this.child});

  final ApiError? error;
  final Widget child;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 12,
    children: [
      if (error case final error?)
        Semantics(
          liveRegion: true,
          child: Text(
            error.text(context.l10n),
            style: context.type.caption.tinted(context.colors.sosText),
          ),
        ),
      child,
    ],
  );
}

/// The words of docs/PLAY.md 5.5, all of them and unchanged. Above them the picture, or
/// the face of whoever has entered something.
class _Words extends StatelessWidget {
  const _Words({this.asked, this.given, this.isSmall = false});

  final (Member, AskedWhat)? asked;

  /// The face leaves more room for the words, above two tall buttons.
  final bool isSmall;

  /// When they said yes.
  final DateTime? given;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final c = context.colors;
    final t = context.type;
    final given = this.given;
    final asked = this.asked;
    final words = Padding(
      padding: FbSpace.page,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbTitle(
            asked == null
                ? l10n.healthAskTitle
                : asked.$2.text(l10n, by: format.isolate(asked.$1.name)),
          ),
          if (asked != null) ...[
            const SizedBox(height: 4),
            Text(l10n.healthAskNobody, style: t.body.tinted(c.inkSoft)),
          ],
          const SizedBox(height: 16),
          Text(l10n.healthAskWhy, style: t.body),
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: FbWholeWords(
              balanced: true,
              child: Text.rich(
                TextSpan(
                  text: given == null
                      ? l10n.healthAskQuestion
                      : l10n.healthAgreedOn(date: format.fullDate(given)),
                  style: t.label,
                  children: [
                    TextSpan(text: ' ${l10n.healthAskBack}', style: t.body),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(l10n.healthDisclaimer, style: t.caption.tinted(c.inkSoft)),
        ],
      ),
    );
    if (asked == null) return FbPictureAbove('meds', size: 184, child: words);
    return Column(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox.shrink(),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 24),
          child: Center(
            child: MemberAvatar(
              asked.$1,
              size: isSmall || context.textScale > 1.15 ? 88 : 112,
              showState: false,
            ),
          ),
        ),
        words,
      ],
    );
  }
}
