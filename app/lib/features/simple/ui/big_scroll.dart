import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// The part of a large page that may be longer than the screen. Nobody has to know that
/// one can swipe: then a button below it leads on, and from the end back to the top.
class BigScroll extends StatelessWidget {
  const BigScroll({required this.child, this.controller, super.key});

  final Widget child;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) => _Scroll(
    controller: controller,
    shares: false,
    keepsLast: false,
    highest: double.infinity,
    children: [child],
  );
}

/// Tiles below each other that share the height of the page: each gets what its words
/// need, and what is left makes them equally high. In very large text, or with many of
/// them, they scroll like a [BigScroll].
class BigTiles extends StatelessWidget {
  const BigTiles(
    this.tiles, {
    this.lit,
    this.keepsLast = false,
    this.highest = double.infinity,
    super.key,
  });

  final List<Widget> tiles;

  /// Which one is lit. As long as it is below the edge, the way to it is.
  final int? lit;

  /// The last one never scrolls away: it is the way to help.
  final bool keepsLast;

  /// Few tiles need not fill the page.
  final double highest;

  @override
  Widget build(BuildContext context) => _Scroll(
    shares: true,
    lit: lit,
    keepsLast: keepsLast,
    highest: highest,
    children: tiles,
  );
}

class _Scroll extends StatefulWidget {
  const _Scroll({
    required this.children,
    required this.shares,
    required this.keepsLast,
    required this.highest,
    this.lit,
    this.controller,
  });

  final List<Widget> children;
  final bool shares;
  final bool keepsLast;
  final double highest;
  final int? lit;
  final ScrollController? controller;

  @override
  State<_Scroll> createState() => _ScrollState();
}

class _ScrollState extends State<_Scroll> {
  final _own = ScrollController();
  final _content = GlobalKey();
  bool _isAtEnd = false;
  bool _leadsToLit = false;

  /// Counts the steps, so that a trembling second tap touches nothing of what has come.
  int _steps = 0;

  ScrollController get _scroll => widget.controller ?? _own;

  _RenderBig get _big =>
      _content.currentContext!.findRenderObject()! as _RenderBig;

  @override
  void didUpdateWidget(_Scroll old) {
    super.didUpdateWidget(old);
    if (old.lit == widget.lit) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _scroll.hasClients) _look(_scroll.position);
    });
  }

  @override
  void dispose() {
    _own.dispose();
    super.dispose();
  }

  bool _look(ScrollMetrics metrics) {
    final isAtEnd = metrics.extentAfter <= 1;
    final lit = widget.lit;
    final leadsToLit = lit != null && _big.hides(lit, metrics.pixels);
    if (isAtEnd != _isAtEnd || leadsToLit != _leadsToLit) {
      setState(() {
        _isAtEnd = isAtEnd;
        _leadsToLit = leadsToLit;
      });
    }
    return false;
  }

  void _go() {
    final position = _scroll.position;
    final to = _isAtEnd ? 0.0 : math.min(_big.next, position.maxScrollExtent);
    setState(() => _steps++);
    if (context.reduceMotion) return position.jumpTo(to);
    unawaited(
      position.animateTo(to, duration: FbMotion.turn, curve: Curves.easeInOut),
    );
  }

  @override
  Widget build(BuildContext context) =>
      NotificationListener<ScrollMetricsNotification>(
        onNotification: (n) => n.depth == 0 && _look(n.metrics),
        child: NotificationListener<ScrollUpdateNotification>(
          onNotification: (n) => n.depth == 0 && _look(n.metrics),
          child: LayoutBuilder(
            builder: (context, space) => SingleChildScrollView(
              controller: _scroll,
              child: _Big(
                key: _content,
                height: space.maxHeight,
                shares: widget.shares,
                keepsLast: widget.keepsLast,
                highest: widget.highest,
                scroll: _scroll,
                ground: context.colors.ground,
                children: [
                  for (final (i, child) in widget.children.indexed)
                    if (widget.keepsLast && i == widget.children.length - 1)
                      // The way to help never waits.
                      child
                    else
                      FbSteady.after(_steps, key: child.key, child: child),
                  FbSteady.after(
                    _steps,
                    child: _Way(
                      isAtEnd: _isAtEnd,
                      isLit: _leadsToLit,
                      onTap: _go,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}

/// "Devamı", or back to the top. Both are equally high, whatever the language and however
/// large the letters: a word on two lines would push the end of the page away again, and
/// nobody would ever get there.
class _Way extends StatelessWidget {
  const _Way({required this.isAtEnd, required this.isLit, required this.onTap});

  final bool isAtEnd;
  final bool isLit;
  final VoidCallback onTap;

  static const _round = BorderRadius.all(Radius.circular(FbSize.button));

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    final ink = isLit ? c.onSun : c.ink;
    final heading = context.type.heading;
    final line = MediaQuery.textScalerOf(
      context,
    ).scale(heading.fontSize! * heading.height!);
    return Center(
      heightFactor: 1,
      child: Semantics(
        button: true,
        child: FbTap(
          onTap: onTap,
          color: isLit ? c.sun : c.card,
          side: isLit ? BorderSide.none : BorderSide(color: c.line),
          borderRadius: _round,
          child: SizedBox(
            height: math.max(FbSize.button, line),
            child: Padding(
              padding: const EdgeInsetsDirectional.only(start: 20, end: 24),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: FbSpace.x2,
                children: [
                  Icon(
                    isAtEnd ? FbIcons.arrowUp : FbIcons.arrowDown,
                    size: 24 * math.min(context.textScale, 1.5),
                    color: ink,
                  ),
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        isAtEnd ? l10n.simpleTop : l10n.simpleMore,
                        style: heading.tinted(ink),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The last child is the way on. It has a place only when the others need more height
/// than there is.
class _Big extends MultiChildRenderObjectWidget {
  const _Big({
    required this.height,
    required this.shares,
    required this.keepsLast,
    required this.highest,
    required this.scroll,
    required this.ground,
    required super.children,
    super.key,
  });

  final double height;
  final bool shares;
  final bool keepsLast;
  final double highest;
  final ScrollController scroll;
  final Color ground;

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderBig(this);

  @override
  void updateRenderObject(BuildContext context, _RenderBig renderObject) =>
      renderObject.widget = this;
}

class _Place extends ContainerBoxParentData<RenderBox> {}

class _RenderBig extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _Place>,
        RenderBoxContainerDefaultsMixin<RenderBox, _Place> {
  _RenderBig(this._widget);

  static const _gap = FbSpace.item;
  static const _lowest = 96.0;

  /// On a small phone, when that keeps all of them on one page.
  static const _lowestToFit = 88.0;
  static const _fade = 20.0;

  _Big _widget;
  set widget(_Big value) {
    final old = _widget;
    _widget = value;
    if (old.scroll != value.scroll && attached) {
      old.scroll.removeListener(markNeedsLayout);
      value.scroll.addListener(markNeedsLayout);
    }
    if (old.height != value.height ||
        old.shares != value.shares ||
        old.keepsLast != value.keepsLast ||
        old.highest != value.highest ||
        old.scroll != value.scroll) {
      markNeedsLayout();
    }
    if (old.ground != value.ground) markNeedsPaint();
  }

  /// The words do not fit, so the way on has a place.
  bool _isLong = false;

  /// What is on the screen, and where the part ends that moves.
  double _scrolled = 0;
  double _end = 0;
  final _clip = LayerHandle<ClipRectLayer>();

  /// Whether most of one of them is still behind the lower edge.
  bool hides(int index, double scrolled) {
    if (!_isLong) return false;
    final child = getChildrenAsList()[index];
    final middle = _placeOf(child).offset.dy + child.size.height / 2;
    return middle > scrolled + _end - _scrolled;
  }

  /// Where the page begins after a step: with the first tile that is not whole yet.
  /// Within one that is longer than the page the last lines seen stay on it.
  double get next {
    final cut = getChildrenAsList().firstWhereOrNull(
      (child) =>
          !_stays(child) &&
          _placeOf(child).offset.dy + child.size.height > _end + 0.5,
    );
    final top = cut == null ? 0.0 : _placeOf(cut).offset.dy;
    if (top > _scrolled + 1) return top;
    return _scrolled + (_end - _scrolled) * 0.75;
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _widget.scroll.addListener(markNeedsLayout);
  }

  @override
  void detach() {
    _widget.scroll.removeListener(markNeedsLayout);
    super.detach();
  }

  @override
  void dispose() {
    _clip.layer = null;
    super.dispose();
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _Place) child.parentData = _Place();
  }

  static _Place _placeOf(RenderBox child) => child.parentData! as _Place;

  bool _stays(RenderObject child) =>
      child == lastChild ||
      _widget.keepsLast && child == childBefore(lastChild!);

  @override
  void performLayout() {
    final width = constraints.maxWidth;
    final height = _widget.height;
    final way = lastChild!;
    final others = getChildrenAsList()..removeLast();
    if (_widget.shares) {
      _share(others, width);
    } else {
      final free = BoxConstraints.tightFor(width: width);
      for (final child in others) {
        child.layout(free, parentUsesSize: true);
      }
    }
    way.layout(BoxConstraints.tightFor(width: width), parentUsesSize: true);

    var top = 0.0;
    for (final child in others) {
      _placeOf(child).offset = Offset(0, top);
      top += child.size.height + _gap;
    }
    final all = math.max<double>(0, top - _gap);
    _isLong = all > height + 0.5;
    if (!_isLong) {
      size = constraints.constrain(Size(width, all));
      _scrolled = 0;
      _end = all;
      return;
    }

    size = constraints.constrain(Size(width, all + _gap + way.size.height));
    final position = _widget.scroll.hasClients ? _widget.scroll.position : null;
    final scrolled = position != null && position.hasPixels
        ? math.max<double>(0, position.pixels)
        : 0.0;
    // After something has gone it may have been scrolled further than there is.
    var bottom = math.min(scrolled + height, size.height);
    _scrolled = bottom - height;
    if (_widget.keepsLast) {
      final last = others.last;
      bottom -= last.size.height;
      _placeOf(last).offset = Offset(0, bottom);
      bottom -= _gap;
    }
    bottom -= way.size.height;
    _placeOf(way).offset = Offset(0, bottom);
    _end = bottom - _gap;
  }

  void _share(List<RenderBox> tiles, double width) {
    final room = _widget.height - _gap * (tiles.length - 1);
    final words = [for (final tile in tiles) tile.getMinIntrinsicHeight(width)];
    List<double> atLeast(double lowest) => [
      for (final height in words) math.max(lowest, height),
    ];
    var needs = atLeast(_lowestToFit);
    if (needs.sum > room) needs = atLeast(_lowest);
    final share = math.min(_widget.highest, _shareOf(room, needs));
    for (final (i, tile) in tiles.indexed) {
      tile.layout(
        BoxConstraints.tightFor(
          width: width,
          height: math.max(needs[i], share),
        ),
        parentUsesSize: true,
      );
    }
  }

  /// How high all those become that need less.
  static double _shareOf(double height, List<double> needs) {
    final open = [...needs]..sort();
    var left = height;
    while (open.isNotEmpty) {
      final share = left / open.length;
      if (open.last <= share) return share;
      left -= open.removeLast();
    }
    return 0;
  }

  Rect get _window => Rect.fromLTRB(0, _scrolled, size.width, _end);

  @override
  void paint(PaintingContext context, Offset offset) {
    if (!_isLong) {
      _clip.layer = null;
      return _paintMoving(context, offset);
    }
    _clip.layer = context.pushClipRect(
      needsCompositing,
      offset,
      _window,
      _paintMoving,
      oldLayer: _clip.layer,
    );
    final window = _window.shift(offset);
    if (_isCut(_scrolled)) _paintFade(context, window.topLeft, isBelow: true);
    if (_isCut(_end)) {
      final edge = window.bottomLeft - const Offset(0, _fade);
      _paintFade(context, edge, isBelow: false);
    }
    for (final child in getChildrenAsList()) {
      if (_stays(child)) {
        context.paintChild(child, _placeOf(child).offset + offset);
      }
    }
  }

  /// Whether something goes on behind an edge at this height.
  bool _isCut(double height) => getChildrenAsList().any((child) {
    final top = _placeOf(child).offset.dy;
    return !_stays(child) &&
        top < height - 1 &&
        top + child.size.height > height + 1;
  });

  void _paintMoving(PaintingContext context, Offset offset) {
    for (final child in getChildrenAsList()) {
      if (child == lastChild || _isLong && _stays(child)) continue;
      context.paintChild(child, _placeOf(child).offset + offset);
    }
  }

  /// What goes on behind an edge becomes one with the ground there.
  void _paintFade(PaintingContext context, Offset at, {required bool isBelow}) {
    final ground = _widget.ground;
    final clear = ground.withValues(alpha: 0);
    context.canvas.drawRect(
      at & Size(size.width, _fade),
      Paint()
        ..shader = ui.Gradient.linear(at, at + const Offset(0, _fade), [
          if (isBelow) ...[ground, clear] else ...[clear, ground],
        ]),
    );
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) {
    for (final child in getChildrenAsList().reversed) {
      if (!_isLong && child == lastChild) continue;
      if (_isLong && !_stays(child) && !_window.contains(position)) continue;
      final isHit = result.addWithPaintOffset(
        offset: _placeOf(child).offset,
        position: position,
        hitTest: (result, at) => child.hitTest(result, position: at),
      );
      if (isHit) return true;
    }
    return false;
  }

  @override
  Rect? describeApproximatePaintClip(RenderObject child) =>
      _isLong && !_stays(child) ? _window : null;

  /// A screen reader goes on to what is behind the edge, and [showOnScreen] brings it.
  @override
  Rect? describeSemanticsClip(RenderObject? child) =>
      child == null || _stays(child) ? null : Offset.zero & size;

  @override
  void visitChildrenForSemantics(RenderObjectVisitor visitor) {
    for (final child in getChildrenAsList()) {
      if (_isLong || child != lastChild) visitor(child);
    }
  }

  /// Not behind what stays at the lower edge.
  @override
  void showOnScreen({
    RenderObject? descendant,
    Rect? rect,
    Duration duration = Duration.zero,
    Curve curve = Curves.ease,
  }) {
    var child = descendant;
    while (child != null && child.parent != this) {
      child = child.parent;
    }
    if (!_isLong || descendant == null || child == null || _stays(child)) {
      return super.showOnScreen(
        descendant: descendant,
        rect: rect,
        duration: duration,
        curve: curve,
      );
    }
    final place = MatrixUtils.transformRect(
      descendant.getTransformTo(this),
      rect ?? descendant.paintBounds,
    );
    final stays = _widget.height - (_end - _scrolled);
    super.showOnScreen(
      descendant: this,
      rect: place.topLeft & Size(place.width, place.height + stays),
      duration: duration,
      curve: curve,
    );
  }
}
