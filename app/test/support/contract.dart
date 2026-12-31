import 'dart:convert';
import 'dart:io';

import 'package:fambrella/core/api/json.dart';

/// What the real server takes and answers. The server writes `docs/api/contract.json`
/// from its own routes and refuses to pass its tests while that file is old, so neither
/// side can move alone.
///
/// An id is only a word here: the tests call people `ayse` and not by a uuid.
class Contract {
  Contract._(Json json)
    : _calls = [
        for (final MapEntry(:key, :value) in (json['calls'] as Json).entries)
          _Call(key, value as Json),
      ],
      _errors = (json['errors'] as Json).cast(),
      _frames = json['frames'] as Json,
      _events = json['events'] as Json,
      _feed = json['feed'] as Json,
      _envelopes = {
        for (final part in ['notifications', 'silent'])
          for (final MapEntry(:key, :value) in (json[part] as Json).entries)
            key: {
              ...switch (value) {
                Map() => value.keys.cast<String>(),
                List() => value.cast<String>(),
                _ => const <String>[],
              },
            },
      };

  static final Contract ours = Contract._(
    jsonDecode(File('../docs/api/contract.json').readAsStringSync()) as Json,
  );

  final List<_Call> _calls;
  final Map<String, int> _errors;
  final Json _frames;
  final Json _events;
  final Json _feed;

  /// By type, the names in the data of what a phone is told. One that may be missing ends
  /// with `?` in [_envelopes] alone.
  late final Map<String, Set<String>> envelopes = {
    for (final MapEntry(:key, :value) in _envelopes.entries)
      key: {for (final name in value) name.replaceAll('?', '')},
  };
  final Map<String, Set<String>> _envelopes;

  /// The names without which the server never sends this type.
  Set<String> needed(String type) => {
    for (final name in _envelopes[type] ?? const <String>{})
      if (!name.endsWith('?')) name,
  };

  Iterable<String> get errors => _errors.keys;

  /// Whether there is any call with this address.
  bool knows(String path) => _calls.any((call) => call.partsOf(path) != null);

  /// Why the server would refuse this. Empty when it would take it. [body] is null when
  /// there is none, and [isFile] when it is one, which only the server can look into.
  List<String> request(
    String method,
    String path,
    Map<String, String> query,
    Object? body, {
    bool isFile = false,
  }) {
    final call = _of(method, path);
    if (call == null) return ['the server has no such call'];
    final schema = call.body;
    return [
      ..._Check(call.path, isText: true).of(call.partsOf(path), 'path'),
      if (call.query case final shape?)
        ..._Check(shape, isText: true).of(query, 'query')
      else if (query.isNotEmpty)
        'query: the server looks at none',
      if (isFile)
        ...const []
      else if (schema != null)
        ..._Check(schema).of(body, 'body')
      else if (body != null)
        'body: the server looks at none',
    ];
  }

  /// Why the server would never answer this.
  List<String> answer(String method, String path, Object? json) {
    final call = _of(method, path);
    if (call == null) return const [];
    final shapes = call.answers;
    if (json == null && shapes.containsKey('204')) return const [];
    final shape = shapes['200'] ?? shapes['201'] ?? shapes['202'];
    if (shape == null) return ['answer: the server sends none'];
    return [
      ..._Check(shape as Json).of(json, 'answer'),
      // Their data has no schema on the server, only a type.
      if (path.endsWith('/feed')) ..._entries(_feed, json),
    ];
  }

  /// Why the server would never fail like this.
  List<String> error(int status, String code) => [
    if (!_errors.containsKey(code))
      'error: the server knows no "$code"'
    else if (_errors[code] != status)
      'error: "$code" comes with ${_errors[code]} and not with $status',
  ];

  /// What the live connection may say.
  Set<String> get events => _events.keys.toSet();

  /// Why the live connection would never say this.
  List<String> event(String type, Object? data) => _data(_events, type, data);

  /// Why the server would not understand this over the live connection.
  List<String> frame(Object? json) => _Check(_frames).of(json, 'frame');

  static List<String> _entries(Json types, Object? json) => [
    if (json case {'items': final List<dynamic> items})
      for (final item in items)
        if (item case {'type': final String type, 'data': final Object? data})
          ..._data(types, type, data),
  ];

  static List<String> _data(Json types, String type, Object? data) {
    if (!types.containsKey(type)) return ['$type: the server has none'];
    final fields = types[type] as Json?;
    if (fields == null) return const [];
    if (data is! Map) return ['$type: the data is no object'];
    final names = {for (final name in fields.keys) name.replaceAll('?', '')};
    return [
      for (final MapEntry(key: name, value: kind) in fields.entries)
        if (data.containsKey(name.replaceAll('?', '')))
          ..._field(
            '$type.$name',
            kind as String,
            data[name.replaceAll('?', '')],
          )
        else if (!name.endsWith('?'))
          '$type.$name: missing',
      for (final name in data.keys)
        if (!names.contains(name)) '$type.$name: unknown',
    ];
  }

  /// [kind] is how TypeScript writes it: `string | null`, `Date`, `1 | 2`, `Point`.
  static List<String> _field(String at, String kind, Object? value) {
    final kinds = [for (final one in kind.split('|')) one.trim()];
    final fits = kinds.any(
      (one) => switch (one) {
        'null' => value == null,
        'string' => value is String,
        'Date' => value is String && DateTime.tryParse(value) != null,
        'number' => value is num,
        'boolean' => value is bool,
        _ when one.endsWith('[]') => value is List,
        _ when one.startsWith("'") => "'$value'" == one,
        _ when num.tryParse(one) != null => value == num.parse(one),
        // Described somewhere else. That there is one is all we know.
        _ => value != null,
      },
    );
    return [if (!fits) '$at: ${jsonEncode(value)} is no $kind'];
  }

  _Call? _of(String method, String path) {
    final fitting = [
      for (final call in _calls)
        if (call.method == method && call.partsOf(path) != null) call,
    ]..sort((a, b) => a.names.length.compareTo(b.names.length));
    // `/lists/suggestions` comes before `/lists/:id`.
    return fitting.firstOrNull;
  }
}

class _Call {
  factory _Call(String call, Json json) {
    final [method, path] = call.split(' ');
    final names = [
      for (final match in RegExp(r':(\w+)').allMatches(path)) match[1]!,
    ];
    final pattern = path
        .replaceAll('.', r'\.')
        .replaceAll(RegExp(r':\w+'), '([^/]+)');
    return _Call._(method, names, RegExp('^$pattern\$'), json);
  }

  _Call._(this.method, this.names, this._pattern, this._json);

  final String method;
  final List<String> names;
  final RegExp _pattern;
  final Json _json;

  /// What stands in [path] for each of the [names]. Null when it is another call.
  Map<String, String>? partsOf(String path) {
    final match = _pattern.firstMatch(path);
    if (match == null) return null;
    return {
      for (final (i, name) in names.indexed)
        name: Uri.decodeComponent(match[i + 1]!),
    };
  }

  /// The family of an address is not described by the call itself.
  Json get path {
    final described = _json['path'] as Json?;
    final known = described?['properties'] as Json? ?? const {};
    return {
      'type': 'object',
      'properties': {
        for (final name in names)
          name: known[name] ?? {'type': 'string', 'format': 'uuid'},
      },
      r'$defs': ?described?[r'$defs'],
    };
  }

  Json? get query => _json['query'] as Json?;
  Json? get body => _json['body'] as Json?;
  Json get answers => _json['answers'] as Json;
}

/// Holds JSON against a JSON Schema, as far as zod writes one. It knows every word that
/// stands in the file and stumbles over a new one, so nothing is passed over in silence.
class _Check {
  _Check(this.root, {this.isText = false});

  final Json root;

  /// In an address everything is text, also numbers.
  final bool isText;

  static final _word = RegExp(r'^[\w.-]{1,64}$');
  static final _day = RegExp(r'^\d{4}-\d\d-\d\d$');
  static final _moment = RegExp(
    r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$',
  );

  static const _handled = {
    r'$defs',
    r'$ref',
    'type',
    'properties',
    'required',
    'additionalProperties', //
    'propertyNames', 'items', 'prefixItems', 'enum', 'const', 'anyOf', 'oneOf',
    'allOf', 'not', 'pattern', 'format', 'minLength', 'maxLength', 'minimum',
    'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minItems',
    'maxItems',
    // Say nothing about what is allowed.
    'default', 'title', 'description', 'contentEncoding', 'id',
  };

  List<String> of(Object? value, String at) => _check(value, root, at);

  List<String> _check(Object? value, Json schema, String at) {
    for (final word in schema.keys) {
      if (!_handled.contains(word)) {
        throw UnsupportedError('contract.dart does not know "$word" at $at');
      }
    }
    if (schema[r'$ref'] case final String ref) {
      final target = ref == '#'
          ? root
          : (root[r'$defs'] as Json)[ref.split('/').last] as Json;
      return _check(value, target, at);
    }
    final problems = <String>[
      if (schema['not'] != null) '$at: never allowed',
      if (schema.containsKey('const') && !_same(value, schema['const']))
        '$at: ${_short(value)} instead of ${_short(schema['const'])}',
      if (schema['enum'] case final List<dynamic> known
          when !known.any((one) => _same(value, one)))
        '$at: ${_short(value)} is none of ${_short(known)}',
      for (final part in schema['allOf'] as List<dynamic>? ?? const [])
        ..._check(value, part as Json, at),
    ];
    if (schema['anyOf'] ?? schema['oneOf'] case final List<dynamic> ways) {
      final tried = [for (final way in ways) _check(value, way as Json, at)];
      if (!tried.any((one) => one.isEmpty)) {
        // The way that fits best says most.
        tried.sort((a, b) => _weight(a, at).compareTo(_weight(b, at)));
        problems.addAll(tried.first);
      }
    }
    final type = schema['type'];
    if (type == null) return problems;
    if (type is List) {
      if (type.contains('null') && value == null) return problems;
      final others = type.where((one) => one != 'null').toList();
      if (others.length != 1) {
        throw UnsupportedError('contract.dart does not know the type $type');
      }
      return _check(value, {...schema, 'type': others.single}, at);
    }
    final fits = switch (type) {
      'null' => value == null,
      'boolean' =>
        value is bool || isText && (value == 'true' || value == 'false'),
      'string' => value is String,
      'integer' =>
        _number(value) == _number(value)?.roundToDouble() &&
            _number(value) != null,
      'number' => _number(value) != null,
      'array' => value is List,
      'object' => value is Map,
      _ => throw UnsupportedError('contract.dart does not know the type $type'),
    };
    if (!fits) return problems..add('$at: ${_short(value)} is no $type');
    switch (value) {
      case final Map<dynamic, dynamic> map when type == 'object':
        problems.addAll(_object(map, schema, at));
      case final List<dynamic> list when type == 'array':
        problems.addAll(_list(list, schema, at));
      case final String text when type == 'string':
        problems.addAll(_text(text, schema, at));
      default:
        if (_number(value) case final number? when type != 'boolean') {
          problems.addAll(_size(number, schema, at));
        }
    }
    return problems;
  }

  List<String> _object(Map<dynamic, dynamic> map, Json schema, String at) {
    final known = schema['properties'] as Json? ?? const {};
    final others = schema['additionalProperties'];
    return [
      for (final name in schema['required'] as List<dynamic>? ?? const [])
        if (!map.containsKey(name)) '$at.$name: missing',
      for (final MapEntry(:key, :value) in map.entries)
        if (known[key] case final Json shape)
          ..._check(value, shape, '$at.$key')
        else if (others == false)
          '$at.$key: unknown'
        else ...[
          if (schema['propertyNames'] case final Json names)
            ..._check(key, names, '$at.$key'),
          if (others is Json) ..._check(value, others, '$at.$key'),
        ],
    ];
  }

  List<String> _list(List<dynamic> list, Json schema, String at) {
    final first = schema['prefixItems'] as List<dynamic>? ?? const [];
    return [
      if (schema['minItems'] case final int least when list.length < least)
        '$at: ${list.length} of at least $least',
      if (schema['maxItems'] case final int most when list.length > most)
        '$at: ${list.length} of at most $most',
      for (final (i, value) in list.indexed)
        if (i < first.length)
          ..._check(value, first[i] as Json, '$at[$i]')
        else if (schema['items'] case final Json shape)
          ..._check(value, shape, '$at[$i]'),
    ];
  }

  List<String> _text(String text, Json schema, String at) {
    final isWell = switch (schema['format']) {
      'uuid' => _word.hasMatch(text),
      'date' => _day.hasMatch(text) && DateTime.tryParse(text) != null,
      // Without a zone nobody knows which moment it is.
      'date-time' => _moment.hasMatch(text) && DateTime.tryParse(text) != null,
      'uri' => Uri.tryParse(text)?.hasScheme ?? false,
      null => true,
      final other => throw UnsupportedError(
        'contract.dart does not know the format $other at $at',
      ),
    };
    return [
      if (!isWell) '$at: ${_short(text)} is no ${schema['format']}',
      if (schema['minLength'] case final int least when text.length < least)
        '$at: ${_short(text)} is too short',
      if (schema['maxLength'] case final int most when text.length > most)
        '$at: ${text.length} letters of at most $most',
      if (schema['pattern'] case final String pattern
          when !RegExp(pattern, unicode: true).hasMatch(text))
        '$at: ${_short(text)} does not fit $pattern',
    ];
  }

  List<String> _size(num number, Json schema, String at) => [
    if (schema['minimum'] case final num least when number < least)
      '$at: $number is below $least',
    if (schema['maximum'] case final num most when number > most)
      '$at: $number is above $most',
    if (schema['exclusiveMinimum'] case final num least when number <= least)
      '$at: $number is not above $least',
    if (schema['exclusiveMaximum'] case final num most when number >= most)
      '$at: $number is not below $most',
    if (schema['multipleOf'] case final num step
        when (number / step).roundToDouble() != number / step)
      '$at: $number is no multiple of $step',
  ];

  num? _number(Object? value) => switch (value) {
    final num number => number,
    final String text when isText => num.tryParse(text),
    _ => null,
  };

  bool _same(Object? a, Object? b) =>
      a == b || isText && b is! String && a == '$b';

  /// Fewer problems are better, and those deep inside show that the way was right.
  static int _weight(List<String> problems, String at) =>
      problems.fold(0, (sum, one) => sum + (one.startsWith('$at:') ? 1000 : 1));

  static String _short(Object? value) {
    final text = jsonEncode(value);
    return text.length <= 90 ? text : '${text.substring(0, 90)}…';
  }
}
