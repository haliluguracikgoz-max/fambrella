import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/modules/title_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/shots.dart';

void main() {
  testWidgets('a long word makes the title smaller instead of breaking', (
    tester,
  ) async {
    final title = TextEditingController(text: 'Büyükanneannemin');
    addTearDown(title.dispose);
    await pumpFb(
      tester,
      (_) => Material(
        child: Padding(
          padding: FbSpace.page,
          child: TitleField(
            controller: title,
            hint: 'Ne var?',
            maxLength: 120,
            onChanged: (_) {},
          ),
        ),
      ),
      look: Look.trHuge,
    );
    int lines() {
      final words = tester.allRenderObjects.whereType<RenderEditable>().single;
      return (words.size.height / words.preferredLineHeight).round();
    }

    double size() =>
        tester.widget<EditableText>(find.byType(EditableText)).style.fontSize!;

    expect(lines(), 1);
    final small = size();

    // The words after it go on below.
    title.text = 'Büyükanneannemin yaşı';
    await tester.pump();
    expect(lines(), 2);
    expect(size(), small);

    title.text = 'Pasta';
    await tester.pump();
    expect(lines(), 1);
    expect(size(), greaterThan(small));
  });
}
