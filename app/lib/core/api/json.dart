/// A decoded JSON object.
typedef Json = Map<String, dynamic>;

/// Reads fields with a clear error instead of a type error far away.
///
/// ```dart
/// factory Med.fromJson(Json j) => Med(
///   id: j.str('id'),
///   note: j.strOrNull('note'),
///   startsAt: j.time('startsAt'),
///   times: j.strings('times'),
///   stock: j.objectOrNull('stock', Stock.fromJson),
/// );
/// ```
extension JsonRead on Json {
  T _get<T>(String key) {
    final value = this[key];
    if (value is T) return value;
    throw FormatException('$key: expected $T, got ${value.runtimeType}');
  }

  String str(String key) => _get<String>(key);
  String? strOrNull(String key) => _get<String?>(key);
  bool flag(String key, {bool or = false}) => _get<bool?>(key) ?? or;
  int integer(String key) => _get<num>(key).round();
  int? integerOrNull(String key) => _get<num?>(key)?.round();
  double number(String key) => _get<num>(key).toDouble();
  double? numberOrNull(String key) => _get<num?>(key)?.toDouble();

  /// Times arrive in UTC and stay in UTC; `context.format` shows them locally.
  DateTime time(String key) => DateTime.parse(str(key));
  DateTime? timeOrNull(String key) => switch (strOrNull(key)) {
    final text? => DateTime.parse(text),
    _ => null,
  };

  /// A calendar day, `2026-12-30`, as local midnight.
  DateTime day(String key) => DateTime.parse(str(key));
  DateTime? dayOrNull(String key) => switch (strOrNull(key)) {
    final text? => DateTime.parse(text),
    _ => null,
  };

  T object<T>(String key, T Function(Json) read) => read(_get<Json>(key));
  T? objectOrNull<T>(String key, T Function(Json) read) =>
      switch (_get<Json?>(key)) {
        final json? => read(json),
        _ => null,
      };

  List<T> list<T>(String key, T Function(Json) read) => [
    for (final item in _get<List<dynamic>?>(key) ?? const <dynamic>[])
      read(item as Json),
  ];

  List<String> strings(String key) =>
      (_get<List<dynamic>?>(key) ?? const <dynamic>[]).cast<String>().toList();

  /// An enum by its name on the wire, with a way out for values that are newer than
  /// this app.
  T choice<T extends Enum>(String key, List<T> values, {required T or}) =>
      parseChoice(_get<String?>(key), values, or: or);
}

/// `low_battery` finds `lowBattery`.
T parseChoice<T extends Enum>(String? wire, List<T> values, {required T or}) {
  if (wire == null) return or;
  for (final value in values) {
    if (value.wire == wire || value.name == wire) return value;
  }
  return or;
}

extension WireName on Enum {
  /// `lowBattery` becomes `low_battery`.
  String get wire =>
      name.replaceAllMapped(RegExp('[A-Z]'), (m) => '_${m[0]!.toLowerCase()}');
}

/// `2026-12-30`
String dayToJson(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-'
    '${day.month.toString().padLeft(2, '0')}-'
    '${day.day.toString().padLeft(2, '0')}';

/// `2026-12-30T09:00:00.000Z`
String timeToJson(DateTime time) => time.toUtc().toIso8601String();

/// Reads an answer with several things: `{items: [...]}`.
List<T> readList<T>(Object? json, T Function(Json) read) {
  if (json is! Json || json['items'] is! List<dynamic>) {
    throw FormatException('expected {items: [...]}, got ${json.runtimeType}');
  }
  return json.list('items', read);
}

/// The other way round, for a `PUT` of a whole list.
Json listToJson(Iterable<Json> items) => {
  'items': [...items],
};
