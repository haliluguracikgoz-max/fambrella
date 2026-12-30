import 'package:flutter_test/flutter_test.dart';

/// Everything a screen reader gets to know about the screen: words, what they are and
/// what one can do with them. Nobody who listens can tell two screens with the same text
/// apart.
String spokenBy(WidgetTester tester) => [
  for (final view in tester.binding.renderViews)
    view.owner!.semanticsOwner!.rootSemanticsNode!.toStringDeep(),
].join('\n').replaceAll(RegExp('#[0-9a-f]+'), '');
