/// The rules every feature keeps, looked up in the source: what an analyser cannot know
/// about this app. An exception says why, on the line itself or the one above:
/// `// check:ignore a player runs from left to right in every language`.
library;

/// What is wrong in one file, as `line: what`. [path] starts at the package, with forward
/// slashes: `lib/features/mood/ui/mood_screen.dart`.
List<String> brokenRules(String path, String source) {
  final feature = RegExp('^lib/features/([^/]+)/').firstMatch(path)?.group(1);
  if (feature == null && !path.startsWith('lib/modules/')) return const [];
  final code = _withoutComments(source);
  final found = <(int, String)>[];

  void report(int at, String what) {
    final line = '\n'.allMatches(source.substring(0, at)).length;
    final lines = source.split('\n');
    final said = [if (line > 0) lines[line - 1], lines[line]];
    if (said.any((text) => _ignored.hasMatch(text))) return;
    found.add((line + 1, what));
  }

  for (final (pattern, what) in _patterns) {
    for (final match in pattern.allMatches(code)) {
      report(match.start, what);
    }
  }
  for (final call in _calls.allMatches(code)) {
    if (_turnsWrong(call.group(1)!, _arguments(code, call.end))) {
      report(call.start, 'left and right do not turn in Arabic');
    }
  }
  for (final text in _texts.allMatches(code)) {
    final words = text.group(2)!.replaceAll(_filled, '');
    if (_letters.hasMatch(words)) {
      report(text.start, "a text belongs into l10n: '${text.group(2)}'");
    }
  }
  for (final other in _imports.allMatches(code)) {
    if (feature != null && other.group(1) != feature) {
      report(other.start, 'a feature does not know another one');
    }
  }
  for (final fix in _permissions.allMatches(code)) {
    if (path != 'lib/features/onboarding/ui/location_page.dart') {
      report(fix.start, 'only the page that explains it asks for ${fix[1]}');
    }
  }
  found.sort((a, b) => a.$1.compareTo(b.$1));
  return [for (final (line, what) in found) '$path:$line: $what'];
}

final _ignored = RegExp(r'//\s*check:ignore \S');

final _patterns = [
  (
    RegExp(r'(?<!\w)Alignment\.(center|top|bottom)(Left|Right)'),
    'AlignmentDirectional turns in Arabic',
  ),
  (RegExp(r'(?<!\w)TextAlign\.(left|right)\b'), 'TextAlign.start or .end'),
  (RegExp(r'(?<!\w)Icons\.'), 'icons come from FbIcons'),
  (
    RegExp(r'(?<!\w)Color\(0x|(?<!\w)Colors\.(?!transparent\b)'),
    'colours come from context.colors',
  ),
  (RegExp(r'''['"]https?://'''), 'addresses come from the configuration'),
  (
    RegExp(r'(?<!\w)DateTime\.now\(\)'),
    'clock.now(), so that tests can set it',
  ),
  (RegExp(r'(?<!\w)redirect:\s*(?!redirectWith\b)\S'), 'redirectWith(…)'),
];

final _calls = RegExp(
  r'(?<!\w)(EdgeInsets\.only|EdgeInsets\.fromLTRB|Positioned|BorderRadius\.only)\(',
);
final _imports = RegExp("'package:fambrella/features/([^/]+)/");
final _permissions = RegExp(
  r'fix\(\s*Guard\.(location|backgroundLocation|sms)\b',
);

/// A text that somebody reads: the first thing of a `Text`, or what a component calls it.
final _texts = RegExp(
  r'''(?:(?<!\w)Text\(\s*|(?<!\w)(?:title|subtitle|message|body|label|detail|value|hint|hintText|actionLabel|tooltip):\s*)(['"])((?:\\.|(?!\1).)*)\1''',
);
final _filled = RegExp(r'\$\{[^}]*\}|\$\w+|\\.');
final _letters = RegExp(r'\p{L}{2,}', unicode: true);

/// Whether something looks different when it is not turned round.
bool _turnsWrong(String call, List<String> arguments) {
  if (call == 'EdgeInsets.fromLTRB') {
    return arguments.length == 4 && arguments[0] != arguments[2];
  }
  String? named(String name) {
    for (final argument in arguments) {
      if (argument.startsWith('$name:')) {
        return argument.substring(name.length + 1).trim();
      }
    }
    return null;
  }

  if (call == 'BorderRadius.only') {
    return named('topLeft') != named('topRight') ||
        named('bottomLeft') != named('bottomRight');
  }
  return named('left') != named('right');
}

/// What stands between the brackets, from right behind the first one.
List<String> _arguments(String code, int start) {
  final result = <String>[];
  var depth = 0;
  var from = start;
  for (var i = start; i < code.length; i++) {
    final char = code[i];
    if ('([{'.contains(char)) depth++;
    final isEnd = depth == 0 && char == ')';
    if (isEnd || depth == 0 && char == ',') {
      final argument = code.substring(from, i).trim();
      if (argument.isNotEmpty) result.add(argument);
      from = i + 1;
    }
    if (isEnd) break;
    if (')]}'.contains(char)) depth--;
  }
  return result;
}

/// The same length, so that every place keeps its line.
String _withoutComments(String source) => source.replaceAllMapped(
  RegExp(r'^\s*//.*$', multiLine: true),
  (match) => ' ' * match[0]!.length,
);
