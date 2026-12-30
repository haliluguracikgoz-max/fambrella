import 'package:collection/collection.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';

enum ListKind { shopping, tasks }

/// A shopping or to-do list with everything that is on it.
@immutable
class FamilyList {
  const FamilyList({
    required this.id,
    required this.kind,
    required this.title,
    required this.changedAt,
    this.items = const [],
  });

  factory FamilyList.fromJson(Json json) => FamilyList(
    id: json.str('id'),
    kind: json.choice('kind', ListKind.values, or: ListKind.shopping),
    title: json.str('title'),
    changedAt: json.time('changedAt'),
    items: json.list('items', ListItem.fromJson),
  );

  final String id;
  final ListKind kind;
  final String title;

  /// The last word about the title.
  final DateTime changedAt;

  /// In their order, the ticked ones among the others.
  final List<ListItem> items;

  bool get isShopping => kind == ListKind.shopping;

  List<ListItem> get open => [
    for (final item in items)
      if (!item.isDone) item,
  ];

  /// What is in the basket, or done. The latest comes first: a tick by mistake is
  /// right on top.
  List<ListItem> get done => items
      .where((item) => item.isDone)
      .sorted((a, b) => b.doneAt!.compareTo(a.doneAt!));

  ListItem? item(String id) => items.firstWhereOrNull((item) => item.id == id);

  /// Who is in the shop right now: somebody else has ticked two things within ten
  /// minutes, the latest less than ten minutes ago, and something is still missing.
  String? shopper({required DateTime now, String? meId}) {
    if (!isShopping || open.isEmpty) return null;
    final ticked = done.where((item) => item.doneBy != null);
    final latest = ticked.firstOrNull;
    if (latest == null || latest.doneBy == meId) return null;
    final before = ticked
        .skip(1)
        .firstWhereOrNull((item) => item.doneBy == latest.doneBy);
    bool isSoonAfter(ListItem? item, DateTime then) =>
        item != null &&
        then.difference(item.doneAt!) < const Duration(minutes: 10);
    return isSoonAfter(latest, now) && isSoonAfter(before, latest.doneAt!)
        ? latest.doneBy
        : null;
  }

  FamilyList copyWith({
    String? title,
    DateTime? changedAt,
    List<ListItem>? items,
  }) => FamilyList(
    id: id,
    kind: kind,
    title: title ?? this.title,
    changedAt: changedAt ?? this.changedAt,
    items: items ?? this.items,
  );
}

/// One line of a list.
@immutable
class ListItem {
  const ListItem({
    required this.id,
    required this.text,
    required this.position,
    required this.changedAt,
    this.amount,
    this.assigneeId,
    this.due,
    this.doneAt,
    this.doneBy,
  });

  factory ListItem.fromJson(Json json) => ListItem(
    id: json.str('id'),
    text: json.str('text'),
    amount: json.strOrNull('amount'),
    assigneeId: json.strOrNull('assigneeId'),
    due: json.dayOrNull('dueAt'),
    doneAt: json.timeOrNull('doneAt'),
    doneBy: json.strOrNull('doneBy'),
    position: json.number('position'),
    changedAt: json.time('changedAt'),
  );

  final String id;
  final String text;

  /// "2 kg", "3": as somebody wrote it.
  final String? amount;
  final String? assigneeId;

  /// The day on which it has to be done.
  final DateTime? due;
  final DateTime? doneAt;

  /// Null also while my own tick is still on its way.
  final String? doneBy;
  final double position;

  /// The last word about anything. My next one has to be later, also when the clock of
  /// this phone is slow.
  final DateTime changedAt;

  bool get isDone => doneAt != null;

  /// With what the [body] of a write says. What it does not mention stays.
  ListItem said(Json body) {
    final at = body.time('at');
    T say<T>(String key, T Function() read, T now) =>
        body.containsKey(key) ? read() : now;
    final done = say('done', () => body.flag('done'), isDone);
    return ListItem(
      id: id,
      text: say('text', () => body.str('text'), text),
      amount: say('amount', () => body.strOrNull('amount'), amount),
      assigneeId: say(
        'assigneeId',
        () => body.strOrNull('assigneeId'),
        assigneeId,
      ),
      due: say('dueAt', () => body.dayOrNull('dueAt'), due),
      doneAt: done ? doneAt ?? at : null,
      doneBy: done && isDone ? doneBy : null,
      position: say('position', () => body.number('position'), position),
      changedAt: at,
    );
  }

  /// Everything it says, to put it back on the list as it was.
  Json toJson() => {
    'text': text,
    'amount': amount,
    'assigneeId': assigneeId,
    'dueAt': due == null ? null : dayToJson(due!),
    'done': isDone,
    'position': position,
  };
}
