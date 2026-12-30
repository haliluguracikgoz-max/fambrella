import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_balanced.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_page.dart';
import 'package:fambrella/core/ui/fb_umbrella.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

/// The way from one of the first pages to the next, for a route:
/// `pageBuilder: (_, state) => fbStepPage(state, const StartPage(), hasUmbrella: true)`.
///
/// The words change softly and the umbrella moves to where the next page wants it. A
/// page without one sends it up, out of sight.
Page<T> fbStepPage<T>(
  GoRouterState state,
  Widget page, {
  bool hasUmbrella = false,
}) => CustomTransitionPage<T>(
  key: state.pageKey,
  name: state.name ?? state.path,
  transitionDuration: FbUmbrella.move,
  reverseTransitionDuration: FbUmbrella.move,
  transitionsBuilder: (context, animation, _, child) => FadeTransition(
    opacity: CurvedAnimation(
      parent: animation,
      curve: const Interval(0, 0.4, curve: FbMotion.ease),
    ),
    child: child,
  ),
  child: hasUmbrella
      ? page
      : Stack(
          children: [
            page,
            const Positioned.fill(child: FbUmbrella.away()),
          ],
        ),
);

/// A page of the first minutes: the umbrella, and the words below it.
class FbUmbrellaPage extends StatefulWidget {
  /// The umbrella hangs low (`FbUmbrella.low`) and the words stand where the thumb is.
  /// When there are many, the umbrella makes room.
  const FbUmbrellaPage.low({
    required this.umbrella,
    required this.children,
    this.onCanopy,
    this.bottom,
    super.key,
  }) : _isLow = true;

  /// The umbrella hangs high (`FbUmbrella.high`) with the words right below it. When
  /// somebody scrolls it goes up, as far as [onCanopy] allows.
  const FbUmbrellaPage.high({
    required this.umbrella,
    required this.children,
    this.onCanopy,
    this.bottom,
    super.key,
  }) : _isLow = false;

  final FbUmbrella umbrella;

  /// Lies on the cloth below the clock.
  final FbCanopyBar? onCanopy;
  final List<Widget> children;

  /// Stays above the keyboard and the edge of the screen. Usually an `FbButton`.
  final Widget? bottom;
  final bool _isLow;

  @override
  State<FbUmbrellaPage> createState() => _FbUmbrellaPageState();
}

class _FbUmbrellaPageState extends State<FbUmbrellaPage> {
  final _scrolled = ValueNotifier(false);
  final _more = ValueNotifier(false);

  @override
  void dispose() {
    _scrolled.dispose();
    _more.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollMetrics metrics) {
    _scrolled.value = metrics.pixels > 1;
    _more.value = metrics.extentAfter > 1;
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final inset = MediaQuery.paddingOf(context).bottom;
    final isTyping = MediaQuery.viewInsetsOf(context).bottom > 0;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context, darkBehind: true),
      child: Scaffold(
        backgroundColor: context.colors.ground,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: NotificationListener<ScrollMetricsNotification>(
                onNotification: (n) => _onScroll(n.metrics),
                child: NotificationListener<ScrollUpdateNotification>(
                  onNotification: (n) => _onScroll(n.metrics),
                  child: widget._isLow ? _low(context) : _high(context),
                ),
              ),
            ),
            if (widget.bottom case final bottom?) ...[
              // There is more to read below.
              ValueListenableBuilder(
                valueListenable: _more,
                builder: (context, on, _) => AnimatedContainer(
                  duration: FbMotion.fast,
                  height: FbSize.hairline,
                  color: context.colors.line.withValues(alpha: on ? 1 : 0),
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(
                  20,
                  12,
                  20,
                  12 + (isTyping ? 0 : inset),
                ),
                child: bottom,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _low(BuildContext context) {
    final clock = MediaQuery.paddingOf(context).top;
    return Stack(
      children: [
        LayoutBuilder(
          builder: (context, space) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: space.maxHeight),
              child: IntrinsicHeight(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: _onCloth(widget.umbrella)),
                    ...widget.children,
                    if (widget.bottom == null)
                      SizedBox(
                        height: 12 + MediaQuery.paddingOf(context).bottom,
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
        // The clock keeps its cloth when the umbrella is scrolled away.
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: clock,
          child: IgnorePointer(
            child: ValueListenableBuilder(
              valueListenable: _scrolled,
              builder: (context, on, child) => AnimatedOpacity(
                opacity: on ? 1 : 0,
                duration: FbMotion.fast,
                child: child,
              ),
              child: ColoredBox(color: context.colors.canopy),
            ),
          ),
        ),
      ],
    );
  }

  Widget _high(BuildContext context) {
    final clock = MediaQuery.paddingOf(context).top;
    return CustomScrollView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      slivers: [
        SliverPersistentHeader(
          pinned: true,
          delegate: _Cloth(
            most: widget.umbrella.edge + 16,
            least: clock + (widget.onCanopy == null ? 24 : 72),
            child: _onCloth(widget.umbrella),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.only(bottom: widget.bottom == null ? 24 : 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: widget.children,
            ),
          ),
        ),
      ],
    );
  }

  Widget _onCloth(Widget umbrella) => Stack(
    fit: StackFit.expand,
    clipBehavior: Clip.none,
    children: [
      umbrella,
      if (widget.onCanopy case final onCanopy?)
        Align(
          alignment: Alignment.topCenter,
          child: SafeArea(bottom: false, child: onCanopy),
        ),
    ],
  );
}

class _Cloth extends SliverPersistentHeaderDelegate {
  const _Cloth({required this.most, required this.least, required this.child});

  final double most;
  final double least;
  final Widget child;

  @override
  double get maxExtent => math.max(most, least);

  @override
  double get minExtent => least;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlaps) =>
      child;

  @override
  bool shouldRebuild(_Cloth old) => true;
}

/// What lies on the cloth, at the same height as the bar of an `FbPage`.
class FbCanopyBar extends StatelessWidget {
  const FbCanopyBar({this.start, this.end, super.key});

  /// The arrow back, for most pages.
  FbCanopyBar.back(
    BuildContext context, {
    VoidCallback? onBack,
    this.end,
    super.key,
  }) : start = FbIconButton(
         FbIcons.arrowLeft,
         label: context.l10n.coreBack,
         color: context.colors.onCanopy,
         onPressed: onBack ?? () => fbGoBack(context),
       );

  final Widget? start;
  final Widget? end;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 56),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Row(children: [?start, const Spacer(), ?end]),
    ),
  );
}

/// The words a page of the first minutes begins with.
class FbStepTitle extends StatelessWidget {
  const FbStepTitle(
    this.title, {
    this.subtitle,
    this.below,
    this.isLarge = false,
    super.key,
  }) : assert(subtitle == null || below == null, 'Use one of them');

  final String title;
  final String? subtitle;

  /// Instead of [subtitle], for a line with a link in it.
  final Widget? below;

  /// Under an umbrella that hangs low.
  final bool isLarge;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final under = subtitle == null
        ? below
        : FbBalanced(
            child: Text(
              subtitle!,
              style: t.body.tinted(context.colors.inkSoft),
            ),
          );
    return Padding(
      padding: FbSpace.page.copyWith(top: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            header: true,
            child: FbBalanced(
              child: Text(title, style: isLarge ? t.display : t.title),
            ),
          ),
          if (under != null) ...[const SizedBox(height: 4), under],
        ],
      ),
    );
  }
}
