import 'dart:convert';

import 'package:fambrella/core/l10n/glue.dart';

/// One `l10n/<feature>_<lang>.arb`.
class ArbFile {
  ArbFile(this.feature, this.language, this.texts, this.metadata);

  factory ArbFile.parse(String fileName, String source) {
    final match = RegExp(r'^([a-z]+)_([a-z]{2})\.arb$').firstMatch(fileName);
    if (match == null) {
      throw FormatException('$fileName is not named <feature>_<lang>.arb');
    }
    final json = jsonDecode(source);
    if (json is! Map<String, dynamic>) {
      throw FormatException('$fileName is not a JSON object');
    }
    final texts = <String, String>{};
    final metadata = <String, Object?>{};
    json.forEach((key, value) {
      if (key.startsWith('@@')) return;
      if (key.startsWith('@')) {
        metadata[key.substring(1)] = value;
      } else if (value is String) {
        texts[key] = value;
      } else {
        throw FormatException('$fileName: $key is not a text');
      }
    });
    return ArbFile(match[1]!, match[2]!, texts, metadata);
  }

  final String feature;
  final String language;
  final Map<String, String> texts;
  final Map<String, Object?> metadata;
}

class MergeResult {
  final merged = <String, Map<String, Object?>>{};
  final missing = <String, List<String>>{};
  final featureOf = <String, String>{};
  final problems = <String>[];
  final warnings = <String>[];

  int get keyCount => featureOf.length;
}

/// English is the template: it decides which keys exist and what they contain.
/// A language that misses a key gets the English text and is reported.
MergeResult mergeArbs(List<ArbFile> files, List<String> languages) {
  final result = MergeResult();
  final texts = {for (final l in languages) l: <String, String>{}};
  final metadata = <String, Object?>{};

  for (final file in files) {
    final name = '${file.feature}_${file.language}.arb';
    final target = texts[file.language];
    if (target == null) {
      result.problems.add('$name: unknown language "${file.language}"');
      continue;
    }
    file.texts.forEach((key, text) {
      if (!RegExp('^${file.feature}[A-Z0-9]\\w*\$').hasMatch(key)) {
        result.problems.add(
          '$name: $key must start with "${file.feature}", like ${file.feature}Title',
        );
      }
      if (text.trim().isEmpty) result.problems.add('$name: $key is empty');
      if (text.contains(r'\n')) {
        result.problems.add(
          '$name: $key shows a backslash and an n instead of a new line',
        );
      }
      if (target.containsKey(key)) {
        result.problems.add('$name: $key exists twice');
      }
      target[key] = text;
      if (file.language == 'en') result.featureOf[key] = file.feature;
    });
    if (file.language == 'en') metadata.addAll(file.metadata);
  }

  final english = texts['en'] ?? {};
  for (final key in metadata.keys) {
    if (!english.containsKey(key)) {
      result.problems.add('en: @$key describes a text that does not exist');
    }
  }

  final shapes = <String, MessageShape>{};
  for (final entry in english.entries) {
    try {
      shapes[entry.key] = MessageShape.of(entry.value);
    } on FormatException catch (e) {
      result.problems.add('en: ${entry.key}: ${e.message}');
    }
  }

  for (final language in languages) {
    final own = texts[language]!;
    final missing = result.missing[language] = <String>[];
    final merged = result.merged[language] = <String, Object?>{
      '@@locale': language,
    };
    for (final key in own.keys) {
      if (!english.containsKey(key)) {
        // Left over from a text that is gone. It is left out, nobody has to wait.
        result.warnings.add(
          '$language: $key does not exist in English, remove it',
        );
      }
    }
    for (final key in english.keys.toList()..sort()) {
      final text = own[key];
      if (text == null) missing.add(key);
      final shape = shapes[key];
      merged[key] = glueMessage(
        text ?? english[key]!,
        shape == null ? const {} : _numbersOf(metadata[key], shape),
      );
      if (text != null && shape != null && language != 'en') {
        _compare(language, key, text, shape, result);
      }
      if (language == 'en' && shape != null) {
        _checkPlurals(language, key, shape, result);
        merged['@$key'] = _describe(metadata[key], shape);
      }
    }
  }
  return result;
}

/// The placeholders that stand for a number: those that are counted, those with such a
/// type, and the short names that `FbFormat` fills ("{n} km").
Set<String> _numbersOf(Object? own, MessageShape shape) {
  final given = own is Map<String, dynamic> ? own['placeholders'] : null;
  bool isNumber(String name) {
    final hand = given is Map<String, dynamic> ? given[name] : null;
    final type = hand is Map<String, dynamic> ? hand['type'] : null;
    return const {'int', 'double', 'num'}.contains(type) ||
        const {'n', 'h', 'm'}.contains(name);
  }

  return {...shape.plurals.keys, ...shape.arguments.keys.where(isNumber)};
}

/// Every placeholder gets a type, so that call sites are checked by the compiler.
Map<String, Object?> _describe(Object? own, MessageShape shape) {
  final described = own is Map<String, dynamic>
      ? Map<String, Object?>.of(own)
      : <String, Object?>{};
  final given = described['placeholders'];
  final placeholders = <String, Object?>{};
  for (final MapEntry(:key, :value) in shape.arguments.entries) {
    final hand = given is Map<String, dynamic> ? given[key] : null;
    placeholders[key] =
        hand ?? {'type': value == ArgumentKind.plural ? 'int' : 'String'};
  }
  if (placeholders.isNotEmpty) described['placeholders'] = placeholders;
  return described;
}

void _compare(
  String language,
  String key,
  String text,
  MessageShape english,
  MergeResult result,
) {
  final MessageShape own;
  try {
    own = MessageShape.of(text);
  } on FormatException catch (e) {
    result.problems.add('$language: $key: ${e.message}');
    return;
  }
  final missing = english.arguments.keys.toSet().difference(
    own.arguments.keys.toSet(),
  );
  final extra = own.arguments.keys.toSet().difference(
    english.arguments.keys.toSet(),
  );
  if (extra.isNotEmpty) {
    result.problems.add(
      '$language: $key uses {${extra.join('}, {')}}, English does not',
    );
  }
  if (missing.isNotEmpty) {
    result.problems.add('$language: $key lacks {${missing.join('}, {')}}');
  }
  _checkPlurals(language, key, own, result, english);
}

const _pluralForms = {
  'en': {'one', 'other'},
  'tr': {'other'},
  'fr': {'one', 'other'},
  'de': {'one', 'other'},
  'es': {'one', 'other'},
  'pt': {'one', 'other'},
  'ar': {'one', 'two', 'few', 'many', 'other'},
};

/// Abbreviated units ("5 min") are the same for one and many. So a missing form is
/// only worth a note when English or this language tells them apart.
void _checkPlurals(
  String language,
  String key,
  MessageShape shape,
  MergeResult result, [
  MessageShape? english,
]) {
  for (final MapEntry(key: argument, value: forms) in shape.plurals.entries) {
    final covered = {
      ...forms,
      if (forms.contains('=1')) 'one',
      if (forms.contains('=2')) 'two',
    };
    final lacking = _pluralForms[language]!.difference(covered);
    final matters =
        forms.length > 1 || (english?.plurals[argument] ?? forms).length > 1;
    if (lacking.contains('other')) {
      result.problems.add(
        '$language: $key: the plural of {$argument} has no "other"',
      );
    } else if (lacking.isNotEmpty && matters) {
      result.warnings.add(
        '$language: $key: the plural of {$argument} has no ${lacking.join(', ')}',
      );
    }
  }
}

enum ArgumentKind { text, plural, select }

/// Which arguments an ICU message has and which plural forms it covers.
class MessageShape {
  final arguments = <String, ArgumentKind>{};
  final plurals = <String, Set<String>>{};

  static MessageShape of(String message) {
    final shape = MessageShape();
    final parser = _IcuParser(message, shape)..message(0);
    if (parser.position != message.length) {
      throw FormatException('unexpected "}" at ${parser.position}');
    }
    return shape;
  }
}

class _IcuParser {
  _IcuParser(this.source, this.shape);

  final String source;
  final MessageShape shape;
  int position = 0;

  void message(int depth) {
    while (position < source.length) {
      final char = source[position];
      if (char == '{') {
        position++;
        _argument();
      } else if (char == '}') {
        if (depth == 0) throw FormatException('unexpected "}" at $position');
        return;
      } else {
        position++;
      }
    }
    if (depth > 0) throw const FormatException('a "{" is never closed');
  }

  void _argument() {
    final name = _word();
    if (name.isEmpty) {
      throw FormatException('a placeholder at $position has no name');
    }
    if (_take('}')) {
      shape.arguments.putIfAbsent(name, () => ArgumentKind.text);
      return;
    }
    _expect(',');
    final kind = _word();
    if (kind != 'plural' && kind != 'select') {
      throw FormatException(
        '{$name, $kind}: only plural and select are allowed',
      );
    }
    _expect(',');
    shape.arguments[name] = kind == 'plural'
        ? ArgumentKind.plural
        : ArgumentKind.select;
    final forms = <String>{};
    while (true) {
      _space();
      if (_take('}')) break;
      final form = _word();
      if (form.isEmpty) {
        throw FormatException('a form of {$name} is missing at $position');
      }
      if (!forms.add(form)) throw FormatException('{$name} has "$form" twice');
      _expect('{');
      message(1);
      _expect('}');
    }
    if (kind == 'plural') {
      (shape.plurals[name] ??= {}).addAll(forms);
    } else if (!forms.contains('other')) {
      throw FormatException('the select {$name} has no "other"');
    }
  }

  String _word() {
    _space();
    final match = RegExp(r'[=\w]+').matchAsPrefix(source, position);
    if (match == null) return '';
    position = match.end;
    _space();
    return match[0]!;
  }

  void _space() {
    while (position < source.length && source[position].trim().isEmpty) {
      position++;
    }
  }

  bool _take(String char) {
    if (position >= source.length || source[position] != char) return false;
    position++;
    return true;
  }

  void _expect(String char) {
    _space();
    if (!_take(char)) {
      throw FormatException('expected "$char" at $position');
    }
  }
}
