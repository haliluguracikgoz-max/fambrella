import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The part of a large page that scrolls. Nobody has to know that one can: as long as
/// there is more below, a button leads there.
class BigScroll extends StatefulWidget {
  const BigScroll({
    required this.child,
    this.controller,
    this.pinned = 0,
    super.key,
  });

  final Widget child;
  final ScrollController? controller;

  /// How much at the lower edge never scrolls away.
  final double pinned;

  @override
  State<BigScroll> createState() => _BigScrollState();
}

class _BigScrollState extends State<BigScroll> {
  final _own = ScrollController();
  bool _hasMore = false;
  bool _isMoving = false;

  /// A second tap out of habit must touch nothing of what has just come.
  Timer? _settling;

  ScrollController get _scroll => widget.controller ?? _own;

  @override
  void dispose() {
    _settling?.cancel();
    _own.dispose();
    super.dispose();
  }

  bool _look(ScrollMetrics metrics) {
    final hasMore = metrics.extentAfter > 16;
    if (hasMore != _hasMore) setState(() => _hasMore = hasMore);
    return false;
  }

  Future<void> _goOn() async {
    if (_isMoving) return;
    final position = _scroll.position;
    // The last line seen stays on the page.
    final step = (position.viewportDimension - widget.pinned) * 0.75;
    final to = math.min(position.pixels + step, position.maxScrollExtent);
    setState(() {
      _settling?.cancel();
      _settling = Timer(
        const Duration(milliseconds: 600),
        () => setState(() => _settling = null),
      );
    });
    if (context.reduceMotion) return position.jumpTo(to);
    _isMoving = true;
    await position.animateTo(
      to,
      duration: FbMotion.turn,
      curve: Curves.easeInOut,
    );
    _isMoving = false;
  }

  @override
  Widget build(BuildContext context) =>
      NotificationListener<ScrollMetricsNotification>(
        onNotification: (n) => n.depth == 0 && _look(n.metrics),
        child: NotificationListener<ScrollUpdateNotification>(
          onNotification: (n) => n.depth == 0 && _look(n.metrics),
          child: Stack(
            fit: StackFit.passthrough,
            children: [
              FbFadingEnd(
                isOn: widget.pinned == 0,
                child: AbsorbPointer(
                  // What is pinned is the way to help, and that never waits.
                  absorbing: _settling != null && widget.pinned == 0,
                  child: SingleChildScrollView(
                    controller: _scroll,
                    child: widget.child,
                  ),
                ),
              ),
              if (_hasMore)
                Positioned.fill(
                  bottom: widget.pinned + FbSpace.x2,
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: _More(onTap: () => unawaited(_goOn())),
                  ),
                ),
            ],
          ),
        ),
      );
}

class _More extends StatelessWidget {
  const _More({required this.onTap});

  final VoidCallback onTap;

  static const _round = BorderRadius.all(Radius.circular(FbSize.button));

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: _round,
          boxShadow: [
            BoxShadow(
              color: c.shadow,
              blurRadius: 16,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: FbTap(
          onTap: onTap,
          color: c.card,
          side: BorderSide(color: c.line),
          borderRadius: _round,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: FbSize.button),
            child: Padding(
              padding: const EdgeInsetsDirectional.only(start: 20, end: 24),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: FbSpace.x2,
                children: [
                  Icon(
                    FbIcons.arrowDown,
                    size: 24 * math.min(context.textScale, 1.5),
                  ),
                  Text(context.l10n.simpleMore, style: context.type.heading),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
