import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// The two places of [FbBeside].
enum FbBesidePart { words, end }

/// Words, and what belongs to them at the end of the line: a value, faces, a button.
///
/// When one line is too short for both as they are, [end] goes below the words. So a
/// long word or large text never costs the other one its room: nothing is broken inside,
/// nothing gets smaller.
///
/// `FbRow` and `FbTimeRow` do this by themselves. A row of its own that has words with
/// something beside them takes this instead of a `Row` with an `Expanded`. Signs,
/// switches and ticks are as wide in every language and may stay on the line.
class FbBeside
    extends SlottedMultiChildRenderObjectWidget<FbBesidePart, RenderBox> {
  const FbBeside({
    required this.words,
    required this.end,
    this.line,
    this.spacing = FbSpace.item,
    this.below = 2,
    super.key,
  });

  final Widget words;

  /// Null leaves the whole line to the words.
  final Widget? end;

  /// How high the first line of [words] is, when [end] belongs to that one. Otherwise it
  /// stands beside the middle of all lines.
  final double? line;

  /// Between the two on one line, at least.
  final double spacing;

  /// Between the two when [end] stands below.
  final double below;

  @override
  Iterable<FbBesidePart> get slots => FbBesidePart.values;

  @override
  Widget? childForSlot(FbBesidePart slot) => switch (slot) {
    FbBesidePart.words => words,
    FbBesidePart.end => end,
  };

  @override
  SlottedContainerRenderObjectMixin<FbBesidePart, RenderBox> createRenderObject(
    BuildContext context,
  ) => _RenderBeside(_measuresIn(context));

  @override
  void updateRenderObject(
    BuildContext context,
    SlottedContainerRenderObjectMixin<FbBesidePart, RenderBox> renderObject,
  ) => (renderObject as _RenderBeside).measures = _measuresIn(context);

  _Measures _measuresIn(BuildContext context) => (
    line: line,
    spacing: spacing,
    below: below,
    isRtl: Directionality.of(context) == TextDirection.rtl,
  );
}

typedef _Measures = ({double? line, double spacing, double below, bool isRtl});

class _RenderBeside extends RenderBox
    with SlottedContainerRenderObjectMixin<FbBesidePart, RenderBox> {
  _RenderBeside(this._measures);

  _Measures _measures;
  set measures(_Measures value) {
    if (value == _measures) return;
    _measures = value;
    markNeedsLayout();
  }

  RenderBox get _words => childForSlot(FbBesidePart.words)!;
  RenderBox? get _end => childForSlot(FbBesidePart.end);

  /// Where the two stand in a box that allows [constraints], and how large it is then.
  ({Size size, Offset words, Offset end}) _place(
    BoxConstraints constraints,
    Size words,
    Size end,
  ) {
    final (:line, :spacing, :below, :isRtl) = _measures;
    final both = words.width + spacing + end.width;
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : both;
    double fromStart(double x, Size child) =>
        isRtl ? width - x - child.width : x;
    if (both > width) {
      final y = words.height + below;
      return (
        size: constraints.constrain(Size(width, y + end.height)),
        words: Offset(fromStart(0, words), 0),
        end: Offset(fromStart(0, end), y),
      );
    }
    final height = math.max(words.height, end.height);
    final size = constraints.constrain(Size(width, height));
    return (
      size: size,
      words: Offset(
        fromStart(0, words),
        line == null ? (size.height - words.height) / 2 : 0,
      ),
      end: Offset(
        fromStart(width - end.width, end),
        math.max(0, ((line ?? size.height) - end.height) / 2),
      ),
    );
  }

  static BoxConstraints _loose(BoxConstraints constraints) =>
      BoxConstraints(maxWidth: constraints.maxWidth);

  @override
  void performLayout() {
    final words = _words;
    final end = _end;
    if (end == null) {
      words.layout(constraints, parentUsesSize: true);
      _moveTo(words, Offset.zero);
      size = words.size;
      return;
    }
    words.layout(_loose(constraints), parentUsesSize: true);
    end.layout(_loose(constraints), parentUsesSize: true);
    final place = _place(constraints, words.size, end.size);
    _moveTo(words, place.words);
    _moveTo(end, place.end);
    size = place.size;
  }

  static void _moveTo(RenderBox child, Offset offset) =>
      (child.parentData! as BoxParentData).offset = offset;

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final end = _end;
    if (end == null) return _words.getDryLayout(constraints);
    final loose = _loose(constraints);
    return _place(
      constraints,
      _words.getDryLayout(loose),
      end.getDryLayout(loose),
    ).size;
  }

  @override
  double computeMinIntrinsicWidth(double height) => math.max(
    _words.getMinIntrinsicWidth(double.infinity),
    _end?.getMinIntrinsicWidth(double.infinity) ?? 0,
  );

  @override
  double computeMaxIntrinsicWidth(double height) {
    final words = _words.getMaxIntrinsicWidth(double.infinity);
    final end = _end?.getMaxIntrinsicWidth(double.infinity);
    return end == null ? words : words + _measures.spacing + end;
  }

  @override
  double computeMinIntrinsicHeight(double width) =>
      getDryLayout(BoxConstraints(maxWidth: width)).height;

  @override
  double computeMaxIntrinsicHeight(double width) =>
      computeMinIntrinsicHeight(width);

  @override
  double? computeDryBaseline(
    BoxConstraints constraints,
    TextBaseline baseline,
  ) {
    final end = _end;
    if (end == null) return _words.getDryBaseline(constraints, baseline);
    final loose = _loose(constraints);
    final distance = _words.getDryBaseline(loose, baseline);
    if (distance == null) return null;
    final place = _place(
      constraints,
      _words.getDryLayout(loose),
      end.getDryLayout(loose),
    );
    return distance + place.words.dy;
  }

  @override
  double? computeDistanceToActualBaseline(TextBaseline baseline) {
    final distance = _words.getDistanceToActualBaseline(baseline);
    if (distance == null) return null;
    return distance + (_words.parentData! as BoxParentData).offset.dy;
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in children) {
      context.paintChild(
        child,
        offset + (child.parentData! as BoxParentData).offset,
      );
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      children.any(
        (child) => result.addWithPaintOffset(
          offset: (child.parentData! as BoxParentData).offset,
          position: position,
          hitTest: (result, position) =>
              child.hitTest(result, position: position),
        ),
      );
}
