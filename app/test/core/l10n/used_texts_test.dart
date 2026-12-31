import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Seven people translate every text, so one that nobody sees costs seven times. A key is
/// always written out in the code, never put together.
void main() {
  test('every text is used somewhere', () {
    final keys = {
      for (final file in Directory('l10n').listSync().whereType<File>())
        if (file.path.endsWith('_en.arb'))
          ...(jsonDecode(file.readAsStringSync()) as Map<String, dynamic>).keys
              .where((key) => !key.startsWith('@')),
    };
    final word = RegExp(r'\w+');
    final used = <String>{
      for (final file in Directory('lib').listSync(recursive: true))
        if (file is File &&
            file.path.endsWith('.dart') &&
            !file.path.contains('generated_l10n'))
          for (final match in word.allMatches(file.readAsStringSync()))
            match[0]!,
    };
    expect(keys, isNotEmpty);
    expect(
      keys.difference(used),
      isEmpty,
      reason: 'delete them in l10n/ in all languages, or use them',
    );
  });
}
