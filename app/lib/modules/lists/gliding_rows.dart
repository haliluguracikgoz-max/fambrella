import 'dart:math' as math;

import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';

/// One row of [GlidingRows].
@immutable
class GlidingRow {
  const GlidingRow({required this.id, required this.child, this.group});

  /// Unique among the rows. A row with the same id is the same row, wherever it stands.
  final String id;

  /// A row can be lifted and put down among the others of its group. Null for one that
  /// stays, like a title.
  final Object? group;
  final Widget child;
}

/// Rows below each other that glide when their order changes: what is ticked sinks,
/// what is brought back rises. New rows appear softly and old ones go like that. Holding
/// a row lifts it.
///
/// All rows are built at once, so this is for lists that people write themselves.
class GlidingRows extends StatefulWidget {
  const GlidingRows({
    required this.rows,
    required this.onMove,
    required this.onHold,
    this.into = const {},
    super.key,
  });

  final List<GlidingRow> rows;

  /// Which row stands for others that are not among the [rows], from their id to its.
  /// They sink into it when they go.
  final Map<String, String> into;

  /// A row was put down between two others of its group, or at one of its ends.
  final void Function(String id, {String? after, String? before}) onMove;

  /// A row was held and let go without moving it.
  final ValueChanged<String> onHold;

  @override
  State<GlidingRows> createState() => GlidingRowsState();
}

class GlidingRowsState extends State<GlidingRows>
    with SingleTickerProviderStateMixin {
  late final _progress = AnimationController(vsync: this, value: 1);
  final _column = GlobalKey();

  /// The order while a row is in the air, and until the new one comes from outside.
  List<String>? _order;
  String? _lifted;
  double _liftedY = 0;

  /// Where the finger is on the screen, and how far below the top of the row.
  Offset _finger = Offset.zero;
  double _grip = 0;
  bool _hasMoved = false;
  EdgeDraggingAutoScroller? _scroller;

  /// Not there any more, but still to be seen for a moment.
  List<GlidingRow> _leaving = const [];

  _RenderGliding get _box =>
      _column.currentContext!.findRenderObject()! as _RenderGliding;

  List<GlidingRow> get _rows {
    final order = _order;
    if (order == null) return widget.rows;
    final byId = {for (final row in widget.rows) row.id: row};
    // What came while a row was in the air stands at the end.
    return [for (final id in order) ?byId.remove(id), ...byId.values];
  }

  @override
  void initState() {
    super.initState();
    _progress.addStatusListener((status) {
      if (!status.isCompleted || _leaving.isEmpty) return;
      setState(() => _leaving = const []);
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _progress.duration = context.reduceMotion
        ? Duration.zero
        : const Duration(milliseconds: 250);
  }

  @override
  void didUpdateWidget(GlidingRows oldWidget) {
    super.didUpdateWidget(oldWidget);
    List<String> idsOf(GlidingRows widget) => [
      for (final row in widget.rows) row.id,
    ];
    final ids = idsOf(widget);
    if (_lifted != null && !ids.contains(_lifted)) _end();
    if (_lifted == null && !listEquals(ids, idsOf(oldWidget))) _order = null;
    _leaving = [
      if (!context.reduceMotion)
        for (final row in [..._leaving, ...oldWidget.rows])
          if (!ids.contains(row.id)) row,
    ];
  }

  @override
  void dispose() {
    _scroller?.stopAutoScroll();
    _progress.dispose();
    super.dispose();
  }

  /// Scrolls until the row can be seen.
  void reveal(String id) {
    final index = _rows.indexWhere((row) => row.id == id);
    if (index < 0) return;
    _box.showOnScreen(
      rect: _box.placeOf(index),
      duration: _progress.duration!,
      curve: FbMotion.ease,
    );
  }

  void _lift(String id, LongPressStartDetails details) {
    Feedback.forLongPress(context);
    final rows = _rows;
    final top = _box.topOf(rows.indexWhere((row) => row.id == id));
    _finger = details.globalPosition;
    _grip = _box.globalToLocal(_finger).dy - top;
    _hasMoved = false;
    _scroller = EdgeDraggingAutoScroller(
      Scrollable.of(context),
      velocityScalar: 40,
      onScrollViewScrolled: _follow,
    );
    setState(() {
      _lifted = id;
      _liftedY = top;
      _order = [for (final row in rows) row.id];
    });
  }

  void _drag(LongPressMoveUpdateDetails details) {
    _finger = details.globalPosition;
    _hasMoved |= details.offsetFromOrigin.distance > kTouchSlop;
    if (_hasMoved) _follow();
  }

  /// Keeps the row under the finger and makes room for it.
  void _follow() {
    final rows = _rows;
    final index = rows.indexWhere((row) => row.id == _lifted);
    if (index < 0) return;
    final place = _box.placeOf(index);
    final y = _box.globalToLocal(_finger).dy - _grip;
    final middle = y + place.height / 2;

    var target = index;
    for (var i = index - 1; _isInGroup(rows, i, index); i--) {
      if (middle < _box.placeOf(i).center.dy) target = i;
    }
    for (var i = index + 1; _isInGroup(rows, i, index); i++) {
      if (middle > _box.placeOf(i).center.dy) target = i;
    }
    setState(() {
      _liftedY = y;
      if (target != index) _order = _moved(rows, index, target);
    });
    if (target != index) HapticFeedback.selectionClick();
    _scroller?.startAutoScrollIfNecessary(
      MatrixUtils.transformRect(
        _box.getTransformTo(null),
        Rect.fromLTWH(0, y, place.width, place.height),
      ),
    );
  }

  void _drop() {
    final id = _lifted;
    if (id == null) return;
    setState(_end);
    final rows = _rows;
    final index = rows.indexWhere((row) => row.id == id);
    if (!_hasMoved) {
      widget.onHold(id);
    } else if (widget.rows[index].id != id) {
      _tellPlace(rows, index);
    }
  }

  void _end() {
    _scroller?.stopAutoScroll();
    _scroller = null;
    _lifted = null;
  }

  /// One place up or down, for screen readers.
  void _step(String id, int places) {
    final rows = _rows;
    final index = rows.indexWhere((row) => row.id == id);
    setState(() => _order = _moved(rows, index, index + places));
    _tellPlace(_rows, index + places);
  }

  void _tellPlace(List<GlidingRow> rows, int index) => widget.onMove(
    rows[index].id,
    after: _isInGroup(rows, index - 1, index) ? rows[index - 1].id : null,
    before: _isInGroup(rows, index + 1, index) ? rows[index + 1].id : null,
  );

  static bool _isInGroup(List<GlidingRow> rows, int i, int of) =>
      i >= 0 && i < rows.length && rows[i].group == rows[of].group;

  static List<String> _moved(List<GlidingRow> rows, int from, int to) {
    final ids = [for (final row in rows) row.id];
    return ids..insert(to, ids.removeAt(from));
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    return _GlidingColumn(
      key: _column,
      progress: _progress,
      background: context.colors.ground,
      children: [
        for (final (i, row) in rows.indexed)
          _Slot(
            key: ValueKey(row.id),
            liftedY: row.id == _lifted ? _liftedY : null,
            child: _content(row, rows, i),
          ),
        for (final row in _leaving)
          _Slot(
            key: ValueKey(row.id),
            isLeaving: true,
            into: rows.indexWhere((one) => one.id == widget.into[row.id]),
            child: _content(row, rows, -1),
          ),
      ],
    );
  }

  /// Built the same way wherever the row stands, so that it is still the same one when it
  /// has sunk or goes. The [index] is -1 when it goes.
  Widget _content(GlidingRow row, List<GlidingRow> rows, int index) {
    final id = row.id;
    final canMove = row.group != null && index >= 0;
    final words = WidgetsLocalizations.of(context);
    return IgnorePointer(
      ignoring: index < 0,
      child: ExcludeSemantics(
        excluding: index < 0,
        child: Semantics(
          onLongPress: canMove ? () => widget.onHold(id) : null,
          customSemanticsActions: {
            if (canMove && _isInGroup(rows, index - 1, index))
              CustomSemanticsAction(label: words.reorderItemUp): () =>
                  _step(id, -1),
            if (canMove && _isInGroup(rows, index + 1, index))
              CustomSemanticsAction(label: words.reorderItemDown): () =>
                  _step(id, 1),
          },
          child: GestureDetector(
            onLongPressStart: canMove ? (details) => _lift(id, details) : null,
            onLongPressMoveUpdate: _drag,
            onLongPressEnd: (_) => _drop(),
            onLongPressCancel: () {
              if (_lifted != null) setState(_end);
            },
            excludeFromSemantics: true,
            child: _Paper(isLifted: id == _lifted, child: row.child),
          ),
        ),
      ),
    );
  }
}

/// The strip under a row in the air.
class _Paper extends StatelessWidget {
  const _Paper({required this.isLifted, required this.child});

  final bool isLifted;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AnimatedContainer(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      color: isLifted ? c.card : c.card.withValues(alpha: 0),
      foregroundDecoration: BoxDecoration(
        border: Border.symmetric(
          horizontal: BorderSide(
            color: isLifted ? c.line : c.line.withValues(alpha: 0),
          ),
        ),
      ),
      child: child,
    );
  }
}

class _RowData extends ContainerBoxParentData<RenderBox> {
  /// Where the row belongs, and where it was when it began to glide there.
  double? to;
  double from = 0;

  /// How visible it was then, and how visible it will be.
  double shownFrom = 1;
  double shownTo = 1;

  /// Under a finger instead of where it belongs.
  double? liftedY;

  /// Takes no room any more. It goes [into] the row with this index, or fades where it
  /// is when there is none.
  bool isLeaving = false;
  int into = -1;
}

class _Slot extends ParentDataWidget<_RowData> {
  const _Slot({
    required super.child,
    this.liftedY,
    this.isLeaving = false,
    this.into = -1,
    super.key,
  });

  final double? liftedY;
  final bool isLeaving;
  final int into;

  @override
  void applyParentData(RenderObject renderObject) {
    final data = renderObject.parentData! as _RowData;
    final column = renderObject.parent! as _RenderGliding;
    if (data.isLeaving != isLeaving || data.into != into) {
      data
        ..isLeaving = isLeaving
        ..into = into;
      column.markNeedsLayout();
    }
    if (data.liftedY != liftedY) {
      if (liftedY == null) column._startFromHere();
      data.liftedY = liftedY;
      column.markNeedsPaint();
    }
  }

  @override
  Type get debugTypicalAncestorWidgetClass => _GlidingColumn;
}

class _GlidingColumn extends MultiChildRenderObjectWidget {
  const _GlidingColumn({
    required this.progress,
    required this.background,
    required super.children,
    super.key,
  });

  final AnimationController progress;
  final Color background;

  @override
  _RenderGliding createRenderObject(BuildContext context) =>
      _RenderGliding(progress, background);

  @override
  void updateRenderObject(BuildContext context, _RenderGliding renderObject) =>
      renderObject.background = background;
}

class _RenderGliding extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _RowData>,
        RenderBoxContainerDefaultsMixin<RenderBox, _RowData> {
  _RenderGliding(this._progress, this._background);

  final AnimationController _progress;

  Color _background;
  set background(Color value) {
    if (value == _background) return;
    _background = value;
    markNeedsPaint();
  }

  double get _t => FbMotion.ease.transform(_progress.value);

  _RowData _of(RenderBox child) => child.parentData! as _RowData;

  double _yOf(_RowData data) =>
      data.liftedY ?? data.from + (data.to! - data.from) * _t;

  double _shownOf(_RowData data) {
    // What fades where it is, is gone before the others arrive there.
    final t = data.isLeaving && data.into < 0 ? math.min(1.0, 2 * _t) : _t;
    return data.shownFrom + (data.shownTo - data.shownFrom) * t;
  }

  /// Where the row at [index] belongs.
  Rect placeOf(int index) {
    final child = getChildrenAsList()[index];
    return Offset(0, _of(child).to!) & child.size;
  }

  /// Where it is at this moment.
  double topOf(int index) => _yOf(_of(getChildrenAsList()[index]));

  /// All rows glide on from where they are now.
  void _startFromHere() {
    for (final child in getChildrenAsList()) {
      final data = _of(child);
      if (data.to == null) continue;
      data
        ..from = _yOf(data)
        ..shownFrom = _shownOf(data);
    }
    _progress.forward(from: 0);
  }

  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _RowData) child.parentData = _RowData();
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _progress
      ..addListener(markNeedsPaint)
      ..addStatusListener(_onStatus);
  }

  @override
  void detach() {
    _progress
      ..removeListener(markNeedsPaint)
      ..removeStatusListener(_onStatus);
    super.detach();
  }

  /// Screen readers need to know where the rows have come to rest.
  void _onStatus(AnimationStatus status) {
    if (status.isCompleted) markNeedsSemanticsUpdate();
  }

  @override
  void performLayout() {
    final isFirst = !hasSize;
    final width = BoxConstraints.tightFor(width: constraints.maxWidth);
    final children = getChildrenAsList();
    final places = <double>[];
    var y = 0.0;
    for (final child in children) {
      child.layout(width, parentUsesSize: true);
      final data = _of(child);
      // Those who leave come after all the others.
      if (data.isLeaving) {
        places.add(data.into < 0 ? data.to ?? y : places[data.into]);
      } else {
        places.add(y);
        y += child.size.height;
      }
    }
    double shownTo(_RowData data) => data.isLeaving ? 0 : 1;
    final hasChanged = children.indexed.any((entry) {
      final data = _of(entry.$2);
      return data.to != places[entry.$1] || data.shownTo != shownTo(data);
    });
    if (hasChanged && !isFirst) _startFromHere();
    for (final (i, child) in children.indexed) {
      final data = _of(child);
      if (data.to == null) {
        data
          ..from = places[i]
          ..shownFrom = isFirst ? 1 : 0;
      }
      data
        ..to = places[i]
        ..shownTo = shownTo(data);
    }
    size = constraints.constrain(Size(constraints.maxWidth, y));
  }

  /// What travels far passes above the others, what fades lies below them, and what is
  /// in the air is above all.
  List<RenderBox> get _fromBelow {
    final children = getChildrenAsList();
    int level(RenderBox child) => _of(child).liftedY != null
        ? 3
        : _isTravelling(child)
        ? 2
        : _of(child).isLeaving
        ? 0
        : 1;
    return [
      for (var i = 0; i < 4; i++) ...children.where((c) => level(c) == i),
    ];
  }

  bool _isTravelling(RenderBox child) {
    final data = _of(child);
    return _t < 1 && (data.to! - data.from).abs() > child.size.height * 1.5;
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in _fromBelow) {
      final data = _of(child);
      final at = offset + Offset(0, _yOf(data));
      if (data.liftedY == null && _isTravelling(child)) {
        context.canvas.drawRect(at & child.size, Paint()..color = _background);
      }
      final shown = _shownOf(data);
      if (shown < 1) {
        context.pushOpacity(
          at,
          (shown * 255).round(),
          (context, at) => context.paintChild(child, at),
        );
      } else {
        context.paintChild(child, at);
      }
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) {
    for (final child in _fromBelow.reversed) {
      final isHit = result.addWithPaintOffset(
        offset: Offset(0, _yOf(_of(child))),
        position: position,
        hitTest: (result, position) =>
            child.hitTest(result, position: position),
      );
      if (isHit) return true;
    }
    return false;
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) =>
      transform.translateByDouble(0, _yOf(_of(child)), 0, 1);
}
