import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart' as flutter;
import 'package:flutter_test/flutter_test.dart' show Finder;

/// The finders of Flutter, for words as one types them. The app writes a number and its
/// word with a space that never breaks, and puts what reads in the other direction into
/// isolates. An address may break after its "@". A test need not know:
/// `find.text('5 dk önce')` finds all of them.
const find = FbFinders._();

/// `expect` of Flutter with the same tolerance, for a text or a list of texts.
void expect(Object? actual, Object? matcher, {String? reason, Object? skip}) =>
    flutter.expect(_plain(actual), _plain(matcher), reason: reason, skip: skip);

/// [words] as one types them.
String plain(String words) => words
    .replaceAll('\u00A0', ' ')
    .replaceAll('\u202F', ' ')
    .replaceAll(RegExp('[\u200B\u2066-\u2069]'), '');

Object? _plain(Object? value) => switch (value) {
  final String words => plain(words),
  final List<String> list => [for (final words in list) plain(words)],
  _ => value,
};

class FbFinders implements flutter.CommonFinders {
  const FbFinders._();

  static const _all = flutter.find;

  static String? _wordsOf(Widget widget) => switch (widget) {
    Text(:final data?) => data,
    Text(:final textSpan?) => textSpan.toPlainText(),
    EditableText(:final controller) => controller.text,
    _ => null,
  };

  static bool _isLike(Pattern pattern, String? words) =>
      words != null &&
      (pattern is String
          ? plain(words) == plain(pattern)
          : plain(words).contains(pattern));

  @override
  Finder text(
    String text, {
    bool findRichText = false,
    bool skipOffstage = true,
  }) => findRichText
      ? _all.text(text, findRichText: true, skipOffstage: skipOffstage)
      : byWidgetPredicate(
          (widget) => _isLike(text, _wordsOf(widget)),
          description: 'text "$text"',
          skipOffstage: skipOffstage,
        );

  @override
  Finder textContaining(
    Pattern pattern, {
    bool findRichText = false,
    bool skipOffstage = true,
  }) => findRichText
      ? _all.textContaining(
          pattern,
          findRichText: true,
          skipOffstage: skipOffstage,
        )
      : byWidgetPredicate(
          (widget) {
            final words = _wordsOf(widget);
            return words != null &&
                plain(
                  words,
                ).contains(pattern is String ? plain(pattern) : pattern);
          },
          description: 'text containing $pattern',
          skipOffstage: skipOffstage,
        );

  @override
  Finder widgetWithText(
    Type widgetType,
    String text, {
    bool skipOffstage = true,
  }) => ancestor(
    of: this.text(text, skipOffstage: skipOffstage),
    matching: byType(widgetType, skipOffstage: skipOffstage),
  );

  @override
  Finder bySemanticsLabel(Pattern label, {bool skipOffstage = true}) {
    if (!WidgetsBinding.instance.semanticsEnabled) {
      return _all.bySemanticsLabel(label, skipOffstage: skipOffstage);
    }
    return byElementPredicate(
      (element) =>
          element is RenderObjectElement &&
          _isLike(label, element.renderObject.debugSemantics?.label),
      description: 'spoken label $label',
      skipOffstage: skipOffstage,
    );
  }

  // Everything else as it is.

  @override
  flutter.CommonSemanticsFinders get semantics => _all.semantics;

  @override
  flutter.CommonTextRangeFinders get textRange => _all.textRange;

  @override
  Finder image(ImageProvider image, {bool skipOffstage = true}) =>
      _all.image(image, skipOffstage: skipOffstage);

  @override
  Finder byKey(Key key, {bool skipOffstage = true}) =>
      _all.byKey(key, skipOffstage: skipOffstage);

  @override
  Finder bySubtype<T extends Widget>({bool skipOffstage = true}) =>
      _all.bySubtype<T>(skipOffstage: skipOffstage);

  @override
  Finder byType(Type type, {bool skipOffstage = true}) =>
      _all.byType(type, skipOffstage: skipOffstage);

  @override
  Finder byIcon(IconData icon, {bool skipOffstage = true}) =>
      _all.byIcon(icon, skipOffstage: skipOffstage);

  @override
  Finder widgetWithIcon(
    Type widgetType,
    IconData icon, {
    bool skipOffstage = true,
  }) => _all.widgetWithIcon(widgetType, icon, skipOffstage: skipOffstage);

  @override
  Finder widgetWithImage(
    Type widgetType,
    ImageProvider image, {
    bool skipOffstage = true,
  }) => _all.widgetWithImage(widgetType, image, skipOffstage: skipOffstage);

  @override
  Finder byElementType(Type type, {bool skipOffstage = true}) =>
      _all.byElementType(type, skipOffstage: skipOffstage);

  @override
  Finder byWidget(Widget widget, {bool skipOffstage = true}) =>
      _all.byWidget(widget, skipOffstage: skipOffstage);

  @override
  Finder byWidgetPredicate(
    flutter.WidgetPredicate predicate, {
    String? description,
    bool skipOffstage = true,
  }) => _all.byWidgetPredicate(
    predicate,
    description: description,
    skipOffstage: skipOffstage,
  );

  @override
  Finder byTooltip(Pattern message, {bool skipOffstage = true}) =>
      _all.byTooltip(message, skipOffstage: skipOffstage);

  @override
  Finder byElementPredicate(
    flutter.ElementPredicate predicate, {
    String? description,
    bool skipOffstage = true,
  }) => _all.byElementPredicate(
    predicate,
    description: description,
    skipOffstage: skipOffstage,
  );

  @override
  Finder descendant({
    required flutter.FinderBase<Element> of,
    required flutter.FinderBase<Element> matching,
    bool matchRoot = false,
    bool skipOffstage = true,
  }) => _all.descendant(
    of: of,
    matching: matching,
    matchRoot: matchRoot,
    skipOffstage: skipOffstage,
  );

  @override
  Finder ancestor({
    required flutter.FinderBase<Element> of,
    required flutter.FinderBase<Element> matching,
    bool matchRoot = false,
  }) => _all.ancestor(of: of, matching: matching, matchRoot: matchRoot);

  @override
  Finder backButton() => _all.backButton();

  @override
  Finder closeButton() => _all.closeButton();

  @override
  Finder bySemanticsIdentifier(
    Pattern identifier, {
    bool skipOffstage = true,
  }) => _all.bySemanticsIdentifier(identifier, skipOffstage: skipOffstage);
}
