/// What a page or a sheet may not do once it has waited, for example for the server:
/// close, replace or open something without looking at what lies above it by now. That may
/// be the page of the own SOS, and somebody in need would lose it.
///
/// A sheet closes itself with `closeFbSheet(context)`, a page with `fbGoBack(context)`,
/// everything else goes through `whenInFront(context, …)` or asks `context.isInFront`. An
/// exception says why, as with the rules in `house.dart`.
library;

/// `path:line: what`, for the [sources] of the app by their path. Whoever calls a function
/// that moves something moves too, so all of them are looked at together.
List<String> movesAfterWaiting(Map<String, String> sources) {
  final files = [
    for (final MapEntry(key: path, value: source) in sources.entries)
      _File(path, _Reader(source)),
  ];

  /// The names of those that [fit], as each file knows them: what stands outside of all
  /// classes everywhere, the rest only at home.
  Map<String, Set<String>> namesOf(bool Function(_Function, Set<String>) fit) {
    final everywhere = <String>{};
    final inside = {for (final file in files) file.path: <String>{}};
    for (var before = -1, now = 0; before != now;) {
      before = now;
      for (final file in files) {
        final known = everywhere.union(inside[file.path]!);
        for (final one in file.functions) {
          if (one.name == null || !fit(one, known)) continue;
          (one.isTop ? everywhere : inside[file.path]!).add(one.name!);
        }
      }
      now = inside.values.fold(
        everywhere.length,
        (sum, one) => sum + one.length,
      );
    }
    return inside.map((path, own) => MapEntry(path, own.union(everywhere)));
  }

  final asking = namesOf((function, known) => function.asks(known));
  final moving = namesOf((function, known) => function.moves(known));
  return [
    for (final file in files)
      for (final line in {
        for (final function in file.functions)
          for (final at in function.broken(
            moving[file.path]!,
            asking[file.path]!,
          ))
            ?file.reader.lineOf(at),
      }.toList()..sort())
        '${file.path}:$line: moves after waiting, whatever lies on top by now',
  ];
}

class _File {
  _File(this.path, this.reader) : functions = reader.functions();

  final String path;
  final _Reader reader;
  final List<_Function> functions;
}

sealed class _Step {
  const _Step();
}

class _Wait extends _Step {
  const _Wait(this.name);

  /// The function it waits for, if it is one.
  final String? name;
}

/// `whenInFront(…)` or `isInFront`.
class _Look extends _Step {
  const _Look();
}

class _Call extends _Step {
  const _Call(this.name, this.at, {required this.opens, required this.moves});

  /// Null for what belongs to something else: `api.patch`.
  final String? name;
  final int at;

  /// Shows a page or a sheet, and answers when the person has closed it.
  final bool opens;

  /// Closes, replaces or opens something by itself.
  final bool moves;
}

class _Function {
  _Function(this.name, {this.isTop = false, this.isLater = false});

  /// Null for one without a name.
  final String? name;

  /// Outside every class, and not only for its own file.
  final bool isTop;

  /// `.then((_) => …)`: runs when nobody has tapped on anything.
  final bool isLater;
  final steps = <_Step>[];

  /// Whether it waits for nothing but a person, who sees what they answer.
  bool asks(Set<String> asking) =>
      steps.every((step) => step is! _Wait || asking.contains(step.name)) &&
      steps.any(
        (step) => step is _Call && (step.opens || asking.contains(step.name)),
      );

  /// Whether it moves something without having waited or looked itself.
  bool moves(Set<String> moving) => steps
      .takeWhile((step) => step is _Call)
      .any((step) => _isMove(step, moving));

  /// The places where it moves something after waiting.
  Iterable<int> broken(Set<String> moving, Set<String> asking) sync* {
    var hasWaited = isLater;
    for (final step in steps) {
      switch (step) {
        case _Wait(:final name):
          if (!asking.contains(name)) hasWaited = true;
        case _Look():
          hasWaited = false;
        case _Call():
          if (hasWaited && _isMove(step, moving)) yield step.at;
      }
    }
  }

  static bool _isMove(_Step step, Set<String> moving) =>
      step is _Call && (step.moves || moving.contains(step.name));
}

/// What is still open around a place in the source.
class _Block {
  const _Block({
    this.function,
    this.isArrow = false,
    this.isSwitch = false,
    this.startsLater = false,
  });

  final _Function? function;
  final bool isArrow;
  final bool isSwitch;

  /// The brackets of something like `stream.listen(…)`.
  final bool startsLater;
}

/// Reads a source as far as needed: which function calls what, in which order.
class _Reader {
  _Reader(this.source) : code = withoutWords(source) {
    final open = <int>[];
    for (final match in RegExp(r'[()\[\]{}]').allMatches(code)) {
      if ('([{'.contains(match[0]!)) {
        open.add(match.start);
      } else if (open.isNotEmpty) {
        final start = open.removeLast();
        _ends[start] = match.start;
        _starts[match.start] = start;
      }
    }
  }

  final String source;
  final String code;

  /// Every bracket with its other half.
  final _ends = <int, int>{};
  final _starts = <int, int>{};
  late final List<String> _lines = source.split('\n');

  static final _step = RegExp(r'=>|[(\[{,;)\]}]|\b(?:await|isInFront)\b');
  static final _awaited = RegExp(
    r'\s*((?:[\w.\s!?]|\([^()]*\))*?\w)(?:<[^()]*>)?\(',
  );
  static final _awaitsPush = RegExp(
    r'\s*(?:[\w.\s]|\([^()]*\))*\.push(?:<[^()]*>)?\(',
  );
  static final _opens = RegExp(
    r'(?:\.push|(?<![\w.])(?:showFb(?!Toast\b)\w+|confirmFb))$',
  );
  static final _closes = RegExp(
    r'\.(?:pop|maybePop|popUntil|removeRoute|pushReplacement|replace|go|goBranch)$',
  );

  /// What runs its function when nobody has tapped on anything.
  static final _later = RegExp(
    r'(?:\.(?:then|whenComplete|catchError|listen|listenManual|delayed|periodic'
    r'|addPostFrameCallback)|(?<!\w)Timer)$',
  );
  static final _name = RegExp(r'\w+$');
  static final _types = RegExp(r'<[^()]*>$');
  static final _async = RegExp(r'\b(?:async|sync)\b\*?$');
  static final _body = RegExp(r'\s*(?:(?:async|sync)\b\*?\s*)?(?:=>|\{)');
  static final _ignored = RegExp(r'//\s*check:ignore \S');
  static const _words = {'if', 'for', 'while', 'switch', 'catch'};

  List<_Function> functions() {
    final all = <_Function>[];
    final open = <_Block>[];
    void add(_Step? step) {
      if (step == null) return;
      final around = open.lastWhere(
        (block) => block.function != null,
        orElse: _Block.new,
      );
      around.function?.steps.add(step);
    }

    for (final match in _step.allMatches(code)) {
      final at = match.start;
      final sign = match[0]!;
      if (',;)]}'.contains(sign)) {
        while (open.isNotEmpty && open.last.isArrow) {
          open.removeLast();
        }
        if (_starts.containsKey(at) && open.isNotEmpty) open.removeLast();
      } else if (sign == 'await') {
        add(_waitAt(match.end));
      } else if (sign == 'isInFront') {
        add(const _Look());
      } else if (sign == '=>' || sign == '{') {
        final isArrow = sign == '=>';
        final around = open.lastOrNull;
        final function = isArrow && (around?.isSwitch ?? false)
            ? null
            : _functionAt(at, around);
        if (function != null) all.add(function);
        if (isArrow && function == null) continue;
        open.add(
          _Block(
            function: function,
            isArrow: isArrow,
            isSwitch: function == null && _wordBefore(at) == 'switch',
          ),
        );
      } else {
        if (sign == '(') add(_callAt(at));
        open.add(
          _Block(startsLater: sign == '(' && _later.hasMatch(_before(at))),
        );
      }
    }
    return all;
  }

  /// What stands before [at], without spaces and types.
  String _before(int at) {
    final text = code.substring(at < 200 ? 0 : at - 200, at).trimRight();
    return text.endsWith('>') && !text.endsWith('=>')
        ? text.replaceFirst(_types, '').trimRight()
        : text;
  }

  /// Where the brackets begin that end right before [at].
  int? _bracketsBefore(int at) {
    final text = code.substring(at < 200 ? 0 : at - 200, at);
    final head = text.trimRight().replaceFirst(_async, '').trimRight();
    return head.endsWith(')')
        ? _starts[at - text.length + head.length - 1]
        : null;
  }

  /// The word before the brackets that end right before [at].
  String? _wordBefore(int at) {
    final start = _bracketsBefore(at);
    return start == null ? null : _name.stringMatch(_before(start));
  }

  /// The function whose body begins at [at], if one does.
  _Function? _functionAt(int at, _Block? around) {
    final isLater = around?.startsLater ?? false;
    if (_bracketsBefore(at) == null) {
      // `get family async {`
      return _async.hasMatch(_before(at))
          ? _Function(null, isLater: isLater)
          : null;
    }
    final name = _wordBefore(at);
    if (_words.contains(name)) return null;
    return _Function(
      name,
      isTop: around == null && name != null && !name.startsWith('_'),
      isLater: isLater,
    );
  }

  _Step? _callAt(int at) {
    final before = _before(at);
    final name = _name.stringMatch(before);
    if (name == null || _words.contains(name)) return null;
    if (name == 'whenInFront') return const _Look();
    // The brackets behind the name of a new function.
    final end = _ends[at];
    if (end != null && _body.matchAsPrefix(code, end + 1) != null) return null;
    final opens = _opens.hasMatch(before);
    return _Call(
      _ownName(before),
      at,
      opens: opens,
      moves: opens || _closes.hasMatch(before),
    );
  }

  /// What `await` waits for: null when that is a page or a sheet it has just opened.
  _Wait? _waitAt(int at) {
    if (_awaitsPush.matchAsPrefix(code, at) != null) return null;
    final call = _awaited.matchAsPrefix(code, at)?[1];
    if (call == null) return const _Wait(null);
    return _opens.hasMatch(call) ? null : _Wait(_ownName(call));
  }

  /// The function that [call] ends with, unless it belongs to something else: `a.save`.
  String? _ownName(String call) {
    final name = _name.stringMatch(call)!;
    return call.endsWith('.$name') ? null : name;
  }

  /// The line of [at], counted from 1. Null when somebody has said why it is fine.
  int? lineOf(int at) {
    final line = '\n'.allMatches(code.substring(0, at)).length;
    final said = [if (line > 0) _lines[line - 1], _lines[line]];
    return said.any(_ignored.hasMatch) ? null : line + 1;
  }
}

/// The same length, with nothing but spaces where words and remarks stood.
String withoutWords(String source) {
  final code = StringBuffer();
  void blank(int from, int to) {
    for (var i = from; i < to; i++) {
      code.write(source[i] == '\n' ? '\n' : ' ');
    }
  }

  /// Behind the text that begins at [start].
  int endOfText(int start, {required bool isRaw}) {
    final quote =
        source.startsWith("'''", start) || source.startsWith('"""', start)
        ? source.substring(start, start + 3)
        : source[start];
    var i = start + quote.length;
    while (i < source.length && !source.startsWith(quote, i)) {
      if (!isRaw && source[i] == r'\') {
        i += 2;
      } else if (!isRaw && source.startsWith(r'${', i)) {
        var depth = 1;
        i += 2;
        while (depth > 0 && i < source.length) {
          if (source[i] == "'" || source[i] == '"') {
            i = endOfText(i, isRaw: source[i - 1] == 'r');
            continue;
          }
          if (source[i] == '{') depth++;
          if (source[i] == '}') depth--;
          i++;
        }
      } else {
        i++;
      }
    }
    return i + quote.length;
  }

  var i = 0;
  while (i < source.length) {
    final int end;
    if (source.startsWith('//', i)) {
      final line = source.indexOf('\n', i);
      end = line < 0 ? source.length : line;
    } else if (source.startsWith('/*', i)) {
      end = source.indexOf('*/', i) + 2;
    } else if (source[i] == "'" || source[i] == '"') {
      end = endOfText(i, isRaw: i > 0 && source[i - 1] == 'r');
    } else {
      code.write(source[i++]);
      continue;
    }
    blank(i, end);
    i = end;
  }
  return code.toString();
}
