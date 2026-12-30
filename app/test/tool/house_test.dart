import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import '../../tool/src/house.dart';

const _page = 'lib/features/mood/ui/mood_screen.dart';

void main() {
  test('every feature keeps the rules of the house', () {
    final broken = [
      for (final folder in ['lib/features', 'lib/modules'])
        for (final file in Directory(folder).listSync(recursive: true))
          if (file is File && file.path.endsWith('.dart'))
            ...brokenRules(
              file.path.replaceAll(r'\', '/'),
              file.readAsStringSync(),
            ),
    ];
    expect(broken, isEmpty, reason: 'see tool/src/house.dart');
  });

  group('finds', () {
    const faults = [
      'Align(alignment: Alignment.centerLeft)',
      'Padding(padding: EdgeInsets.only(left: 4))',
      'Padding(padding: EdgeInsets.fromLTRB(4, 0, 8, 0))',
      'Positioned(top: 0, left: 12, child: x)',
      'BorderRadius.only(topLeft: Radius.circular(8))',
      "Text('Kaydet')",
      "FbRow(title: 'Kaydet')",
      r"Text('$count kişi')",
      'Icon(Icons.add)',
      'ColoredBox(color: Color(0xFF000000))',
      'ColoredBox(color: Colors.red)',
      "open('https://www.example.com')",
      'final now = DateTime.now();',
      "import 'package:fambrella/features/chat/chat_module.dart';",
      'protection.fix(Guard.location);',
      'GoRoute(path: a, redirect: (_, state) => null)',
    ];
    for (final fault in faults) {
      test(fault, () => expect(brokenRules(_page, fault), hasLength(1)));
    }
  });

  group('has nothing against', () {
    const fine = [
      'Align(alignment: AlignmentDirectional.centerStart)',
      'Padding(padding: EdgeInsetsDirectional.only(start: 4))',
      'Padding(padding: EdgeInsets.only(top: 4, bottom: 8))',
      'EdgeInsets.fromLTRB(FbSpace.x2, 0, FbSpace.x2, 8)',
      'Positioned(top: 0, left: 0, right: 0, child: f(a, b))',
      'BorderRadius.only(topLeft: r, topRight: r)',
      'Text(l10n.moodTitle)',
      r"Text('$count')",
      r"Text('${format.time(a)} · ${format.time(b)}')",
      'Icon(FbIcons.plus)',
      'GoRoute(path: a, redirect: redirectWith((read, state) => null))',
      "import 'package:fambrella/features/mood/mood_module.dart';",
      '/// `Text("Kaydet")` and Icons.add',
      '// check:ignore a clock\nAlign(alignment: Alignment.centerLeft)',
    ];
    for (final code in fine) {
      test(code, () => expect(brokenRules(_page, code), isEmpty));
    }
  });

  test('lets the page that explains it ask for the location', () {
    expect(
      brokenRules(
        'lib/features/onboarding/ui/location_page.dart',
        'await core.fix(Guard.backgroundLocation);',
      ),
      isEmpty,
    );
  });

  test('says where', () {
    expect(
      brokenRules(_page, "\n\nText('Kaydet')\n").single,
      startsWith('$_page:3: '),
    );
  });
}
