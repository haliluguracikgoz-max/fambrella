import 'dart:math' as math;

import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_fading_end.dart';
import 'package:fambrella/core/ui/fb_head.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_in_front.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

/// A screen: a back arrow, a large title that shrinks into the bar while scrolling,
/// the content, and at most one primary button at the bottom.
///
/// Give it a [body] (one widget, scrolls as a whole; loading, empty and error states
/// from `FbData` sit in the middle by themselves) or [slivers] for long lists.
class FbPage extends StatefulWidget {
  const FbPage({
    this.title,
    this.subtitle,
    this.titleEnd,
    this.face,
    this.onTitle,
    this.onTitleSpoken,
    this.titleHint,
    this.body,
    this.slivers,
    this.actions = const [],
    this.bottom,
    this.onRefresh,
    this.onBack,
    this.hasBack = true,
    this.onTitleHeld,
    this.controller,
    this.background,
    super.key,
  }) : root = false,
       assert((body == null) != (slivers == null), 'Give a body or slivers');

  /// The first page of a tab: the title stays, there is no back arrow.
  const FbPage.root({
    required String this.title,
    this.subtitle,
    this.body,
    this.slivers,
    this.actions = const [],
    this.bottom,
    this.onRefresh,
    this.controller,
    this.background,
    super.key,
  }) : root = true,
       titleEnd = null,
       face = null,
       onTitle = null,
       onTitleSpoken = null,
       titleHint = null,
       onBack = null,
       hasBack = false,
       onTitleHeld = null,
       assert((body == null) != (slivers == null), 'Give a body or slivers');

  final String? title;

  /// One short line under the title.
  final String? subtitle;

  /// At the end of the title, on its first line: the `FbSwitch.alone` for everything on
  /// the page.
  final Widget? titleEnd;

  /// Beside the title of a page about a person: the avatar, [FbHead.faceSize].
  final Widget? face;

  /// The whole head can be pressed. [titleHint] tells a screen reader what for.
  final VoidCallback? onTitle;

  /// Only a screen reader offers it, by a double tap that is held, and says [titleHint].
  /// Instead of [onTitle].
  final VoidCallback? onTitleSpoken;
  final String? titleHint;
  final Widget? body;
  final List<Widget>? slivers;

  /// `FbIconButton`s at the end of the bar, two at most.
  final List<Widget> actions;

  /// Stays above the keyboard and the edge of the screen. Usually an `FbButton`.
  final Widget? bottom;

  /// Pull to refresh.
  final Future<void> Function()? onRefresh;

  /// Instead of simply going back.
  final VoidCallback? onBack;

  /// False for the first page there is.
  final bool hasBack;

  /// The title was held down for two seconds, also the small one in the bar. Only for the
  /// page behind which a silent SOS hides: nothing shows, sounds or says that this is
  /// possible, and nobody finds it by accident.
  final VoidCallback? onTitleHeld;
  final ScrollController? controller;
  final Color? background;
  final bool root;

  @override
  State<FbPage> createState() => _FbPageState();
}

/// Says whether a title stands above. Where none does, the words of a message are the
/// title. A page knows it by itself, only a sheet over a map has to say it.
class FbTitleAbove extends InheritedWidget {
  const FbTitleAbove({required this.isThere, required super.child, super.key});

  final bool isThere;

  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<FbTitleAbove>()?.isThere ??
      true;

  @override
  bool updateShouldNotify(FbTitleAbove old) => isThere != old.isThere;
}

class _FbPageState extends State<FbPage> {
  final _titleKey = GlobalKey();
  final _scrolled = ValueNotifier(false);
  final _titleGone = ValueNotifier(false);

  @override
  void dispose() {
    _scrolled.dispose();
    _titleGone.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollMetrics metrics) {
    if (metrics.axis != Axis.vertical) return false;
    _scrolled.value = metrics.pixels > 1;
    final box = _titleKey.currentContext?.findRenderObject() as RenderBox?;
    _titleGone.value = metrics.pixels > (box?.size.height ?? 48) - 12;
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final background = widget.background ?? c.ground;
    // With a button at the bottom the page ends there.
    final below = widget.bottom == null
        ? MediaQuery.paddingOf(context).bottom + 24
        : 0.0;

    final slivers = [
      if (!widget.root && widget.title != null)
        SliverToBoxAdapter(child: _spoken(_held(_head(), widget.onTitleHeld))),
      if (widget.body != null)
        SliverLayoutBuilder(
          builder: (context, constraints) => SliverToBoxAdapter(
            child: ConstrainedBox(
              // Exactly the rest of the screen: what is centred sits in the middle of
              // it, and a page with little on it does not scroll.
              constraints: BoxConstraints(
                minWidth: double.infinity,
                minHeight: math.max(
                  0,
                  constraints.viewportMainAxisExtent -
                      constraints.precedingScrollExtent -
                      below,
                ),
              ),
              child: widget.body,
            ),
          ),
        )
      else
        ...widget.slivers!,
      if (below > 0) SliverToBoxAdapter(child: SizedBox(height: below)),
    ];

    Widget scroll = NotificationListener<ScrollMetricsNotification>(
      onNotification: (n) => _onScroll(n.metrics),
      child: NotificationListener<ScrollUpdateNotification>(
        onNotification: (n) => n.depth == 0 && _onScroll(n.metrics),
        child: CustomScrollView(
          controller: widget.controller,
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: slivers,
        ),
      ),
    );
    if (widget.onRefresh != null) {
      scroll = RefreshIndicator(
        onRefresh: widget.onRefresh!,
        color: c.ink,
        backgroundColor: c.card,
        elevation: 1,
        strokeWidth: 2,
        child: scroll,
      );
    }

    // Also without a button: when one appears while somebody is writing, the page must not
    // be built anew. That would close the keyboard and scroll back to the top.
    scroll = FbFadingEnd(
      color: background,
      isOn: widget.bottom != null,
      child: scroll,
    );

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: background,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SafeArea(
              bottom: false,
              child: widget.root ? _rootBar(context) : _bar(context),
            ),
            _line(_scrolled),
            Expanded(
              child: MediaQuery.removePadding(
                context: context,
                removeTop: true,
                removeBottom: widget.bottom != null,
                child: FbTitleAbove(
                  isThere: widget.title != null,
                  child: scroll,
                ),
              ),
            ),
            if (widget.bottom != null)
              Padding(
                padding: EdgeInsets.fromLTRB(
                  20,
                  12,
                  20,
                  12 +
                      (MediaQuery.viewInsetsOf(context).bottom > 0
                          ? 0
                          : MediaQuery.paddingOf(context).bottom),
                ),
                child: widget.bottom,
              ),
          ],
        ),
      ),
    );
  }

  Widget _head() {
    final words = FbHead(
      title: widget.title,
      subtitle: widget.subtitle,
      face: widget.face,
    );
    final end = widget.titleEnd;
    final head = Padding(
      key: _titleKey,
      padding: EdgeInsets.fromLTRB(20, end == null ? 4 : 0, 20, 20),
      child: end == null ? words : _TitleWithEnd(title: words, end: end),
    );
    if (widget.onTitle == null) return head;
    return MergeSemantics(
      child: Semantics(
        button: true,
        onTapHint: widget.titleHint,
        child: FbTap(onTap: widget.onTitle, child: head),
      ),
    );
  }

  Widget _spoken(Widget title) => widget.onTitleSpoken == null
      ? title
      : MergeSemantics(
          child: Semantics(
            onLongPress: widget.onTitleSpoken,
            onLongPressHint: widget.titleHint,
            child: title,
          ),
        );

  static Widget _held(Widget title, VoidCallback? onHeld) => RawGestureDetector(
    behavior: HitTestBehavior.opaque,
    excludeFromSemantics: true,
    gestures: {
      if (onHeld != null)
        LongPressGestureRecognizer:
            GestureRecognizerFactoryWithHandlers<LongPressGestureRecognizer>(
              () => LongPressGestureRecognizer(
                duration: const Duration(seconds: 2),
              ),
              (recognizer) => recognizer.onLongPress = onHeld,
            ),
    },
    child: title,
  );

  Widget _line(ValueListenable<bool> visible) => ValueListenableBuilder(
    valueListenable: visible,
    builder: (context, on, _) => AnimatedContainer(
      duration: FbMotion.fast,
      height: 1,
      color: on
          ? context.colors.line
          : context.colors.line.withValues(alpha: 0),
    ),
  );

  /// The box of an icon is larger than its ink, which ends on the margin.
  static const _side = 4.0;

  Widget _rootBar(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 64),
    child: Padding(
      padding: EdgeInsetsDirectional.fromSTEB(
        20,
        8,
        widget.actions.isEmpty ? 20 : _side,
        8,
      ),
      child: Row(
        children: [
          Expanded(
            child: FbHead(title: widget.title, subtitle: widget.subtitle),
          ),
          ...widget.actions,
        ],
      ),
    ),
  );

  Widget _bar(BuildContext context) {
    final t = context.type;
    // What stands at the end of the title needs these 4 for the finger.
    final below = widget.titleEnd == null ? _side : 0.0;
    return ConstrainedBox(
      constraints: BoxConstraints(minHeight: 52 + below),
      child: Padding(
        padding: EdgeInsets.fromLTRB(_side, _side, _side, below),
        child: Row(
          children: [
            // The arrow itself stands on the margin, above the title.
            if (widget.hasBack)
              FbIconButton(
                FbIcons.arrowLeft,
                label: context.l10n.coreBack,
                onPressed: widget.onBack ?? () => fbGoBack(context),
              ),
            Expanded(
              child: widget.title == null
                  ? const SizedBox()
                  : ValueListenableBuilder(
                      valueListenable: _titleGone,
                      builder: (context, gone, child) => _held(
                        AnimatedOpacity(
                          opacity: gone ? 1 : 0,
                          duration: FbMotion.fast,
                          child: child,
                        ),
                        gone ? widget.onTitleHeld : null,
                      ),
                      child: ExcludeSemantics(
                        child: Container(
                          constraints: const BoxConstraints(minHeight: 48),
                          alignment: AlignmentDirectional.centerStart,
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: Text(
                            widget.title!,
                            style: t.label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                    ),
            ),
            ...widget.actions,
          ],
        ),
      ),
    );
  }
}

/// The end is as high as a finger needs, which is more than the line of a title: its box
/// begins above the words.
class _TitleWithEnd extends StatelessWidget {
  const _TitleWithEnd({required this.title, required this.end});

  final Widget title;
  final Widget end;

  static const _above = 8.0;

  @override
  Widget build(BuildContext context) {
    final style = context.type.title;
    final line =
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 10,
      children: [
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: _above),
            child: title,
          ),
        ),
        Padding(
          padding: EdgeInsets.only(
            top: math.max(0, _above + (line - FbSize.touch) / 2),
          ),
          child: end,
        ),
      ],
    );
  }
}

/// Back, or to the start page when this page was opened by a link. When something has
/// opened above it while it waited for the server, for example the own SOS, the page
/// leaves as soon as that is closed.
void fbGoBack(BuildContext context) => whenInFront(context, () {
  final navigator = Navigator.of(context);
  if (navigator.canPop()) {
    navigator.maybePop();
  } else {
    GoRouter.maybeOf(context)?.go('/home');
  }
});

/// Clock, battery and navigation bar of the phone on top of our colours.
SystemUiOverlayStyle fbSystemBars(BuildContext context, {bool? darkBehind}) {
  final dark = darkBehind ?? context.colors.isDark;
  return SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
    statusBarBrightness: dark ? Brightness.dark : Brightness.light,
    systemNavigationBarColor: Colors.transparent,
    systemNavigationBarContrastEnforced: false,
    systemNavigationBarIconBrightness: context.colors.isDark
        ? Brightness.light
        : Brightness.dark,
  );
}
