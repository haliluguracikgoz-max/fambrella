// Looks for what the analyser cannot know: `dart run tool/check.dart`. The same runs
// with the tests.
import 'dart:io';

import 'src/after_waiting.dart';
import 'src/house.dart';

void main() {
  final broken = [
    for (final folder in ['lib/features', 'lib/modules'])
      for (final file in Directory(folder).listSync(recursive: true))
        if (file is File && file.path.endsWith('.dart'))
          ...brokenRules(
            file.path.replaceAll(r'\', '/'),
            file.readAsStringSync(),
          ),
    ...movesAfterWaiting(sourcesOfApp()),
  ];
  broken.forEach(stdout.writeln);
  stdout.writeln(broken.isEmpty ? 'ok' : '${broken.length} broken rule(s)');
  if (broken.isNotEmpty) exitCode = 1;
}
