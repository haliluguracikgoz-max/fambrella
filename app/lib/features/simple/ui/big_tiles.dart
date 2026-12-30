import 'dart:math' as math;

import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// Tiles below each other that share the height of the page: each gets what its words
/// need, and what is left makes them equally high. In very large text, or with many of
/// them, they scroll.
class BigTiles extends StatefulWidget {
  const BigTiles(
    this.tiles, {
    this.keepsLast = false,
    this.highest = double.infinity,
    super.key,
  });

  final List<Widget> tiles;

  /// The last one never scrolls away: it is the way to help.
  final bool keepsLast;

  /// Few tiles need not fill the page.
  final double highest;

  @override
  State<BigTiles> createState() => _BigTilesState();
}

class _BigTilesState extends State<BigTiles> {
  final _scroll = ScrollController();

  /// The height of the last tile, known after the first layout.
  double _pinned = 0;

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  /// Called while it is laid out.
  void _pin(double height) {
    if (height == _pinned) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) setState(() => _pinned = height);
    });
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, space) => BigScroll(
      controller: _scroll,
      pinned: _pinned,
      child: _Shared(
        height: space.maxHeight,
        highest: widget.highest,
        scroll: widget.keepsLast ? _scroll : null,
        onPinned: _pin,
        ground: context.colors.ground,
        children: widget.tiles,
      ),
    ),
  );
}

class _Shared extends MultiChildRenderObjectWidget {
  const _Shared({
    required this.height,
    required this.highest,
    required this.scroll,
    required this.onPinned,
    required this.ground,
    required super.children,
  });

  final double height;
  final double highest;

  /// Null when the last tile scrolls with the others.
  final ScrollController? scroll;

  /// How much the last tile takes away from the room for the others.
  final ValueChanged<double> onPinned;
  final Color ground;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderShared(height, highest, scroll, onPinned, ground);

  @override
  void updateRenderObject(BuildContext context, _RenderShared renderObject) =>
      renderObject
        ..height = height
        ..highest = highest
        ..ground = ground;
}

class _TileData extends ContainerBoxParentData<RenderBox> {}

class _RenderShared extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _TileData>,
        RenderBoxContainerDefaultsMixin<RenderBox, _TileData> {
  _RenderShared(
    this._height,
    this._highest,
    this._scroll,
    this._onPinned,
    this._ground,
  );

  static const _gap = 12.0;
  static const _lowest = 96.0;

  final ScrollController? _scroll;
  final ValueChanged<double> _onPinned;
  double _height;
  double _highest;
  Color _ground;

  set height(double value) {
    if (value == _height) return;
    _height = value;
    markNeedsLayout();
  }

  set highest(double value) {
    if (value == _highest) return;
    _highest = value;
    markNeedsLayout();
  }

  set ground(Color value) {
    if (value == _ground) return;
    _ground = value;
    markNeedsPaint();
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _scroll?.addListener(markNeedsLayout);
  }

  @override
  void detach() {
    _scroll?.removeListener(markNeedsLayout);
    super.detach();
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _TileData) child.parentData = _TileData();
  }

  static _TileData _dataOf(RenderBox tile) => tile.parentData! as _TileData;

  @override
  void performLayout() {
    final width = constraints.maxWidth;
    final tiles = getChildrenAsList();
    if (tiles.isEmpty) {
      size = constraints.constrain(Size(width, 0));
      return;
    }
    final needs = [
      for (final tile in tiles)
        math.max(_lowest, tile.getMinIntrinsicHeight(width)),
    ];
    final share = math.min(
      _highest,
      _shareOf(_height - _gap * (tiles.length - 1), needs),
    );
    final heights = [for (final need in needs) math.max(need, share)];
    var top = 0.0;
    for (final (i, tile) in tiles.indexed) {
      tile.layout(BoxConstraints.tightFor(width: width, height: heights[i]));
      _dataOf(tile).offset = Offset(0, top);
      top += heights[i] + _gap;
    }
    size = constraints.constrain(Size(width, top - _gap));

    final scroll = _scroll;
    if (scroll == null) return;
    _onPinned(heights.last + _gap);
    final scrolled = scroll.hasClients && scroll.position.hasPixels
        ? math.max<double>(0, scroll.offset)
        : 0.0;
    final edge = _height - heights.last + scrolled;
    final last = _dataOf(tiles.last);
    last.offset = Offset(0, math.min(last.offset.dy, edge));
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

  @override
  void paint(PaintingContext context, Offset offset) {
    var tile = firstChild;
    while (tile != null) {
      final data = _dataOf(tile);
      final place = offset + data.offset;
      if (_scroll != null && tile == lastChild) {
        // The others disappear behind it, with the same gap as everywhere.
        context.canvas.drawRect(
          (place - const Offset(0, _gap)) &
              Size(size.width, tile.size.height + _gap),
          Paint()..color = _ground,
        );
      }
      context.paintChild(tile, place);
      tile = data.nextSibling;
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      defaultHitTestChildren(result, position: position);
}
