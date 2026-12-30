import 'dart:math' as math;

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// A picture of the brand from `assets/pictures`: the small umbrella sheltering one
/// thing. Names: see that folder. Every picture has a version for the dark theme.
class FbPicture extends StatelessWidget {
  const FbPicture(
    this.name, {
    this.height = 148,
    this.themed = true,
    super.key,
  });

  final String name;
  final double height;

  /// Whether there is a second version for the dark theme.
  final bool themed;

  @override
  Widget build(BuildContext context) => SvgPicture.asset(
    'assets/pictures/$name${themed && context.colors.isDark ? '-dark' : ''}.svg',
    height: height,
    excludeFromSemantics: true,
    placeholderBuilder: (_) => SizedBox(height: height),
  );
}

/// The two children of [FbPictureAbove].
enum FbPicturePart { picture, words }

/// A picture above the words of a page. It is the first thing that gives way: it gets the
/// room the words leave, [size] at most, and none at all when that is less than 112. Only
/// then the words begin to scroll.
///
/// The body of an `FbPage`, or anything else that knows its height:
/// ```dart
/// body: FbPictureAbove('bell', child: Column(children: [FbTitle(…), …]))
/// ```
class FbPictureAbove
    extends SlottedMultiChildRenderObjectWidget<FbPicturePart, RenderBox> {
  const FbPictureAbove(
    this.name, {
    required this.child,
    this.size = 200,
    super.key,
  }) : gap = 12,
       _isMessage = false;

  /// Picture and words together in the optical middle.
  const FbPictureAbove.message(
    this.name, {
    required this.child,
    this.size = 148,
    this.gap = 24,
    super.key,
  }) : _isMessage = true;

  /// From `assets/pictures`.
  final String? name;
  final Widget child;
  final double size;

  /// Between the picture and the words.
  final double gap;
  final bool _isMessage;

  @override
  Iterable<FbPicturePart> get slots => FbPicturePart.values;

  @override
  Widget? childForSlot(FbPicturePart slot) => switch (slot) {
    FbPicturePart.picture when name != null => FbPicture(name!, height: size),
    FbPicturePart.picture => null,
    FbPicturePart.words => child,
  };

  @override
  SlottedContainerRenderObjectMixin<FbPicturePart, RenderBox>
  createRenderObject(BuildContext context) =>
      _RenderPictureAbove(size: size, gap: gap, isMessage: _isMessage);

  @override
  void updateRenderObject(
    BuildContext context,
    SlottedContainerRenderObjectMixin<FbPicturePart, RenderBox> renderObject,
  ) => (renderObject as _RenderPictureAbove)
    ..most = size
    ..gap = gap
    ..isMessage = _isMessage;
}

class _RenderPictureAbove extends RenderBox
    with SlottedContainerRenderObjectMixin<FbPicturePart, RenderBox> {
  _RenderPictureAbove({
    required double size,
    required double gap,
    required bool isMessage,
  }) : _most = size,
       _gap = gap,
       _isMessage = isMessage;

  double _most;
  set most(double value) {
    if (value == _most) return;
    _most = value;
    markNeedsLayout();
  }

  double _gap;
  set gap(double value) {
    if (value == _gap) return;
    _gap = value;
    markNeedsLayout();
  }

  bool _isMessage;
  set isMessage(bool value) {
    if (value == _isMessage) return;
    _isMessage = value;
    markNeedsLayout();
  }

  static const _least = 112.0;
  static const _widestWords = 360.0;

  RenderBox? get _picture => childForSlot(FbPicturePart.picture);
  RenderBox get _words => childForSlot(FbPicturePart.words)!;

  /// Around the words, and around the picture above them.
  EdgeInsets get _margin =>
      _isMessage ? const EdgeInsets.fromLTRB(32, 24, 32, 96) : EdgeInsets.zero;

  bool _isShown = false;

  BoxConstraints _forWords(double width) => _isMessage
      ? BoxConstraints(
          maxWidth: math.min(width - _margin.horizontal, _widestWords),
        )
      : BoxConstraints.tightFor(width: width);

  /// The side of the picture, 0 without one, and the height of everything.
  ({double picture, double height}) _measure(
    BoxConstraints constraints,
    double words,
  ) {
    final room = constraints.hasBoundedHeight
        ? constraints.maxHeight
        : constraints.minHeight > 0
        ? constraints.minHeight
        : double.infinity;
    final gaps = _isMessage ? _gap : 2 * _gap;
    var picture = _picture == null
        ? 0.0
        : [
            _most,
            room - words - _margin.vertical - gaps,
            constraints.maxWidth - 2 * _margin.left,
          ].reduce(math.min);
    if (picture < _least) picture = 0;
    final content =
        words + _margin.vertical + (picture > 0 ? picture + gaps : 0);
    return (
      picture: picture,
      height: math.max(content, room.isFinite ? room : 0),
    );
  }

  @override
  void performLayout() {
    final width = constraints.maxWidth;
    final words = _words..layout(_forWords(width), parentUsesSize: true);
    final measured = _measure(constraints, words.size.height);
    size = constraints.constrain(Size(width, measured.height));

    final side = measured.picture;
    _isShown = side > 0;
    _picture?.layout(BoxConstraints.tight(Size.square(side)));
    final top = _isMessage
        ? _margin.top +
              math.max(
                    0,
                    size.height -
                        _margin.vertical -
                        words.size.height -
                        (_isShown ? side + _gap : 0),
                  ) /
                  2
        : math.max(0, size.height - words.size.height - side) / 2;
    if (_picture case final picture?) {
      (picture.parentData! as BoxParentData).offset = Offset(
        (width - side) / 2,
        top,
      );
    }
    (words.parentData! as BoxParentData).offset = Offset(
      (width - words.size.width) / 2,
      _isMessage
          ? top + (_isShown ? side + _gap : 0)
          : size.height - words.size.height,
    );
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final words = _words.getDryLayout(_forWords(constraints.maxWidth));
    return constraints.constrain(
      Size(constraints.maxWidth, _measure(constraints, words.height).height),
    );
  }

  /// Without the picture: whoever asks learns how little is enough.
  double _enough(double width) =>
      _words.getMaxIntrinsicHeight(_forWords(width).maxWidth) +
      _margin.vertical;

  @override
  double computeMinIntrinsicHeight(double width) => _enough(width);

  @override
  double computeMaxIntrinsicHeight(double width) => _enough(width);

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final child in children) {
      if (child == _picture && !_isShown) continue;
      context.paintChild(
        child,
        offset + (child.parentData! as BoxParentData).offset,
      );
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      result.addWithPaintOffset(
        offset: (_words.parentData! as BoxParentData).offset,
        position: position,
        hitTest: (result, position) =>
            _words.hitTest(result, position: position),
      );
}
