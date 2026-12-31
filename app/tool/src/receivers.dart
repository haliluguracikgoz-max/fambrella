/// Whether the phone packages can hear what they listen for. A receiver that is registered
/// as not exported hears only the system itself. Some broadcasts come from an app that
/// belongs to Android, and then nothing arrives: no error, no line in the log. No test on a
/// computer sees that, only a phone does.
library;

/// Only Android can send these, but it does so from an app: the lock screen and the
/// telephone part.
const _fromApps = [
  'ACTION_USER_PRESENT',
  'android.intent.action.USER_PRESENT',
  'android.intent.action.SIM_STATE_CHANGED',
];

/// What is wrong in the Kotlin files of one package, as `path:line: what`. [sources] are the
/// files by their path, all of them at once, because one file may register for another.
List<String> deafReceivers(Map<String, String> sources) {
  final functions = [
    for (final MapEntry(key: path, value: source) in sources.entries)
      ..._functions(path, _withoutComments(source)),
  ];
  final helpers = {
    for (final f in functions)
      if (f.isClosed || f.opensWith != null) f.name: f.opensWith,
  };
  final found = <String>{};
  for (final f in functions) {
    void look(int from, String part) {
      for (final broadcast in _fromApps) {
        final at = part.indexOf(broadcast);
        if (at < 0) continue;
        final line =
            f.line + '\n'.allMatches(f.body.substring(0, from + at)).length;
        found.add('${f.path}:$line: a closed receiver never hears $broadcast');
      }
    }

    if (f.isClosed) look(0, f.body);
    for (final MapEntry(key: name, value: open) in helpers.entries) {
      for (final call in RegExp('\\b$name\\(').allMatches(f.body)) {
        final arguments = _arguments(f.body, call.end);
        if (open != null && arguments.contains('$open = true')) continue;
        look(call.end, arguments);
      }
    }
  }
  return found.toList()..sort();
}

class _Function {
  _Function(this.path, this.name, this.line, this.body);

  final String path;
  final String name;
  final int line;
  final String body;

  /// It registers a receiver, and only in the way that shuts other apps out.
  bool get isClosed =>
      body.contains('RECEIVER_NOT_EXPORTED') &&
      !body.contains('RECEIVER_EXPORTED');

  /// It leaves that to whoever calls it: the name of the parameter that lets other apps in.
  String? get opensWith => _choice.firstMatch(body)?[1];
}

final _choice = RegExp(
  r'if \((\w+)\) (?:\w+\.)?RECEIVER_EXPORTED else (?:\w+\.)?RECEIVER_NOT_EXPORTED',
);

final _start = RegExp(
  r'^([ \t]*)(?:[a-z]+ )*fun (?:<[^>]*> )?(?:[\w<>?]+\.)?(\w+)\(',
  multiLine: true,
);

/// Every function with all that is inside it, other functions too: a receiver has one of its
/// own, and what it listens for stands before it and how it is registered behind it. The next
/// line that is not further in ends it, unless it only closes a bracket.
Iterable<_Function> _functions(String path, String code) sync* {
  for (final start in _start.allMatches(code)) {
    final after = RegExp(
      '\n(?!${start[1]}[ \\t]|${start[1]}[)}]|[ \\t]*(?:\n|\$))',
    ).allMatches(code, start.end);
    yield _Function(
      path,
      start[2]!,
      '\n'.allMatches(code.substring(0, start.start)).length + 1,
      code.substring(start.start, after.firstOrNull?.start),
    );
  }
}

/// What stands between the brackets, from right behind the opening one.
String _arguments(String code, int from) {
  var depth = 1;
  for (var i = from; i < code.length; i++) {
    if (code[i] == '(') depth++;
    if (code[i] == ')' && --depth == 0) return code.substring(from, i);
  }
  return code.substring(from);
}

/// The lines stay where they are, so that the numbers are right.
String _withoutComments(String code) => code
    .replaceAllMapped(
      RegExp(r'/\*[\s\S]*?\*/'),
      (m) => '\n' * '\n'.allMatches(m[0]!).length,
    )
    .replaceAll(RegExp('(?<![:"])//.*'), '');
