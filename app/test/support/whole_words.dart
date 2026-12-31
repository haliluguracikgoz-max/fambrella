import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// Fails when a word on the screen is broken inside, or is drawn smaller than its style
/// has it at the usual text size. Both happen in large letters and long languages when
/// something beside a word takes its room.
///
/// Runs after every picture.
void expectWholeWords(WidgetTester tester) {
  final problems = wordsWithoutRoom(tester);
  if (problems.isEmpty) return;
  fail('Words have too little room.\n\n${problems.join('\n')}');
}

/// What is drawn as a whole, in the size there is room for. Its words may get smaller with
/// it, but are not broken either.
const _drawings = {
  // The health card as the other one gets it, above the button that sends it.
  'SharedCard',
  // The round thing with the faces around it.
  'FbShelter',
  // What turns away on a wheel gets narrower.
  'ListWheelViewport',
};

/// One sentence for every text on the screen that [expectWholeWords] does not accept.
List<String> wordsWithoutRoom(WidgetTester tester) {
  final drawings = {
    for (final element in tester.allElements)
      if (_drawings.contains('${element.widget.runtimeType}'))
        element.renderObject,
  };
  final page =
      tester.view.physicalSize.width / tester.view.devicePixelRatio - 40;
  return [
    for (final text in textsOnScreen(tester, drawings: drawings))
      // One letter is the sign of a face and grows with it.
      if (text.words.length > 1) ?_problemOf(text, page),
  ];
}

/// A panel that gets smaller as a whole to fit may do so by less than anybody sees.
const _hardlySmaller = 0.97;

/// Larger than every style for reading. A numeral that fills a panel is still large when
/// the panel needs a little of its room for the words below it.
const _large = 40.0;

/// Smaller than this nobody can read it, and a word somebody wrote that would have to be
/// is broken.
const _smallest = 11.0;

String? _problemOf(TextOnScreen text, double page) {
  if (text.brokenWord case final word?) {
    if (text.isWiderThan(page * text.styleSize / _smallest)) return null;
    return '"$word" is broken inside, on a line of ${text.room.round()}: '
        '"${text.words}"';
  }
  if (text.isDrawing ||
      text.size >= text.styleSize * _hardlySmaller ||
      text.size >= _large ||
      text.isWiderThan(page)) {
    return null;
  }
  return '"${text.words}" is drawn in ${text.size.toStringAsFixed(1)} instead '
      'of ${text.styleSize}';
}

/// Every text that is painted and at least partly on the screen. What is inside of
/// [drawings] says so.
List<TextOnScreen> textsOnScreen(
  WidgetTester tester, {
  Set<RenderObject?> drawings = const {},
}) {
  final screen =
      Offset.zero & (tester.view.physicalSize / tester.view.devicePixelRatio);
  final found = <TextOnScreen>[];
  void look(RenderObject object, {bool isDrawing = false}) {
    if (object is RenderParagraph && object.hasSize) {
      final text = TextOnScreen._(object, isDrawing: isDrawing);
      if (text.words.isNotEmpty && text.area.overlaps(screen)) found.add(text);
    }
    object.visitChildren((child) {
      if (!object.paintsChild(child)) return;
      look(child, isDrawing: isDrawing || drawings.contains(child));
    });
  }

  tester.binding.renderViews.forEach(look);
  return found;
}

class TextOnScreen {
  TextOnScreen._(this._paragraph, {required this.isDrawing})
    : words = _paragraph.text
          .toPlainText(
            includeSemanticsLabels: false,
            includePlaceholders: false,
          )
          // Icons are letters of a font of their own.
          .replaceAll(RegExp('[\uE000-\uF8FF]'), '')
          .trim(),
      _toScreen = _paragraph.getTransformTo(null);

  final RenderParagraph _paragraph;
  final Matrix4 _toScreen;
  final String words;

  /// It is part of something that is drawn larger and smaller as a whole.
  final bool isDrawing;

  late final Rect area = MatrixUtils.transformRect(
    _toScreen,
    Offset.zero & _paragraph.size,
  );

  /// What a line may be wide, as it is painted.
  double get room => _paragraph.constraints.maxWidth * _shrunk;

  /// By how much it is painted smaller than it was laid out.
  double get _shrunk => MatrixUtils.transformRect(
    _toScreen,
    const Rect.fromLTWH(0, 0, 1, 1),
  ).width;

  double get styleSize => _paragraph.text.style?.fontSize ?? 14;

  /// The size of the letters on the screen.
  double get size => _paragraph.textScaler.scale(styleSize) * _shrunk;

  /// Whether one of its words has no room on a line of [width] even at the usual text
  /// size. It then has to be drawn smaller, wherever it stands.
  bool isWiderThan(double width) =>
      _paragraph.getMinIntrinsicWidth(double.infinity) *
          styleSize /
          _paragraph.textScaler.scale(styleSize) >
      width;

  /// The first word that goes on in the next line. A line may end behind a hyphen.
  String? get brokenWord {
    if (!_paragraph.softWrap ||
        _paragraph.getMinIntrinsicWidth(double.infinity) <=
            _paragraph.constraints.maxWidth + 0.5) {
      return null;
    }
    final all = _paragraph.text.toPlainText(includeSemanticsLabels: false);
    for (final word in RegExp(r'[^\s\u00AD\u200B-]+').allMatches(all)) {
      final boxes = _paragraph.getBoxesForSelection(
        TextSelection(baseOffset: word.start, extentOffset: word.end),
      );
      // A letter from another font has a box of another height on the same line.
      final high = _paragraph.textScaler.scale(styleSize);
      if (boxes.any((box) => box.bottom - boxes.first.bottom > high * 0.7)) {
        return word[0];
      }
    }
    return null;
  }
}
