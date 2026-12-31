import 'dart:math' as math;

import 'package:collection/collection.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

/// How wide [words] are on one line, in the text size of the phone unless [scaler] says
/// otherwise.
double widthOf(
  BuildContext context,
  String words,
  TextStyle style, {
  TextScaler? scaler,
}) => _sizeOf(context, words, style, scaler: scaler).width;

/// How high [words] are on lines of [width], in the text size of the phone.
double heightOf(
  BuildContext context,
  String words,
  TextStyle style, {
  required double width,
}) => _sizeOf(context, words, style, width: width).height;

/// On one line, unless a [width] is given.
Size _sizeOf(
  BuildContext context,
  String words,
  TextStyle style, {
  TextScaler? scaler,
  double? width,
}) {
  final painter = TextPainter(
    text: TextSpan(
      text: words,
      style: MediaQuery.boldTextOf(context)
          ? style.copyWith(fontWeight: FontWeight.bold)
          : style,
    ),
    textDirection: Directionality.of(context),
    textScaler: scaler ?? MediaQuery.textScalerOf(context),
    maxLines: width == null ? 1 : null,
  )..layout(maxWidth: width ?? double.infinity);
  final size = painter.size;
  painter.dispose();
  return size;
}

/// One text size for [words] that share a row, as a factor: that of the phone, or the
/// largest at which the longest of them fits into [width]. Never below 11.
double scaleThatFits(
  BuildContext context,
  Iterable<String> words, {
  required TextStyle style,
  required double width,
}) {
  final longest = [
    1.0,
    for (final word in words)
      widthOf(context, word, style, scaler: TextScaler.noScaling),
  ].max;
  return math.max(
    11 / style.fontSize!,
    math.min(context.textScale, width / longest),
  );
}

/// The names of people for narrow places on one line, below faces for example: the whole
/// name where it fits into [width], otherwise its first word, so that it still begins with
/// the letter in the face. A name stays whole, and gets dots there, when its first word is
/// too long as well or when somebody else has the same one.
List<String> namesThatFit(
  BuildContext context,
  List<String> names, {
  required double width,
  required TextStyle style,
}) {
  bool fits(String words) => widthOf(context, words, style) <= width;
  final firsts = [
    for (final name in names) name.trim().split(RegExp('[ -]')).first,
  ];
  return [
    for (final (i, name) in names.indexed)
      if (!fits(name) &&
          firsts[i].characters.length > 2 &&
          firsts.where((first) => first == firsts[i]).length == 1 &&
          fits(firsts[i]))
        firsts[i]
      else
        name,
  ];
}

/// Says how high its child is, after the frame in which that changed.
class FbMeasured extends SingleChildRenderObjectWidget {
  const FbMeasured({
    required this.onHeight,
    required Widget super.child,
    super.key,
  });

  final ValueChanged<double> onHeight;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderMeasured(onHeight);

  @override
  void updateRenderObject(BuildContext context, RenderObject renderObject) =>
      (renderObject as _RenderMeasured).onHeight = onHeight;
}

class _RenderMeasured extends RenderProxyBox {
  _RenderMeasured(this.onHeight);

  ValueChanged<double> onHeight;
  double? _told;

  @override
  void performLayout() {
    super.performLayout();
    final height = size.height;
    if (height == _told) return;
    _told = height;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (attached) onHeight(height);
    });
  }
}
