import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/lists/amounts.dart';
import 'package:fambrella/modules/lists/family_list.dart';
import 'package:uuid/uuid.dart';

/// One change of a list, in the words of `docs/api/features.md`. Its [path] begins with
/// `/lists`, below the path of the family.
typedef ListWrite = ({String method, String path, Json? body, DateTime at});

final _address = RegExp(
  r'/lists(?:/([\w-]+)(?:/(items|clear-done)(?:/([\w-]+))?)?)?(?:\?|$)',
);

extension ListsAfterWrite on List<FamilyList> {
  /// The lists as they will be when [write] has arrived. The server decides by the times
  /// of all changes; here what this person did last counts, because they have just seen
  /// it.
  List<FamilyList> after(ListWrite write) {
    final address = _address.firstMatch(write.path);
    final body = write.body ?? const {};
    final [listId, part, itemId] = [
      for (var i = 1; i < 4; i++) address?.group(i),
    ];

    List<FamilyList> change(FamilyList Function(FamilyList list) next) => [
      for (final list in this) list.id == listId ? next(list) : list,
    ];

    return switch ((write.method, part)) {
      ('POST', null) => [
        ...where((list) => list.id != body['id']),
        FamilyList(
          id: body.str('id'),
          kind: body.choice('kind', ListKind.values, or: ListKind.shopping),
          title: body.str('title'),
          changedAt: write.at,
        ),
      ],
      ('PATCH', null) => change(
        (list) =>
            list.copyWith(title: body.str('title'), changedAt: body.time('at')),
      ),
      ('DELETE', null) => [...where((list) => list.id != listId)],
      ('POST', 'items') => change(
        (list) => _withItem(list, body.str('id'), body),
      ),
      ('PATCH', 'items') => change((list) => _withItem(list, itemId!, body)),
      ('DELETE', 'items') => change(
        (list) => list.copyWith(
          items: [...list.items.where((item) => item.id != itemId)],
        ),
      ),
      ('POST', 'clear-done') => change((list) {
        final cleared = body.strings('itemIds').toSet();
        return list.copyWith(
          items: [
            ...list.items.where((i) => !i.isDone || !cleared.contains(i.id)),
          ],
        );
      }),
      _ => this,
    };
  }
}

/// Changes an item, or puts one on the list that is new or was taken off.
FamilyList _withItem(FamilyList list, String id, Json body) {
  final known = list.item(id);
  if (known == null && !body.containsKey('text')) return list;
  final last = list.items.fold(0.0, (last, i) => math.max(last, i.position));
  final item =
      known ??
      ListItem(
        id: id,
        text: body.str('text'),
        position: last + 1,
        changedAt: body.time('at'),
      );
  return list.copyWith(
    items: [...list.items.where((i) => i.id != id), item.said(body)].sorted((
      a,
      b,
    ) {
      final order = a.position.compareTo(b.position);
      return order != 0 ? order : a.id.compareTo(b.id);
    }),
  );
}

/// Everything one can do with a list. Whoever makes the writer decides where the changes
/// go: to the family, or nowhere.
class ListWriter {
  const ListWriter(this._send);

  final Future<void> Function(ListWrite write) _send;

  /// Returns the id of the new list.
  Future<String> create(ListKind kind, String title) async {
    final id = const Uuid().v4();
    await _send(
      _write('POST', '', {'id': id, 'kind': kind.wire, 'title': title}),
    );
    return id;
  }

  Future<void> rename(FamilyList list, String title) => _send(
    _write('PATCH', '/${list.id}', {
      'title': title,
      'at': _after(list.changedAt),
    }),
  );

  Future<void> delete(FamilyList list) =>
      _send(_write('DELETE', '/${list.id}'));

  /// Writes [lines] on the list and returns the ids of their items. What is there
  /// already is not written twice, and what lies in the basket comes out again.
  Future<List<String>> put(
    FamilyList list,
    List<ListLine> lines,
    FbLanguage language, {
    String? assigneeId,
    DateTime? due,
  }) async {
    final ids = <String>[];
    var now = list;
    for (final line in lines) {
      final (:id, :write) = _placeOf(
        line,
        now,
        language,
        assigneeId: assigneeId,
        due: due,
      );
      ids.add(id);
      if (write == null) continue;
      await _send(write);
      now = [now].after(write).single;
    }
    return ids;
  }

  /// The item that [line] ends up in, and what there is to say about it.
  static ({String id, ListWrite? write}) _placeOf(
    ListLine line,
    FamilyList list,
    FbLanguage language, {
    required String? assigneeId,
    required DateTime? due,
  }) {
    bool isSame(ListItem item) =>
        isSameText(item.text, line.text, language) &&
        // Can and Zeynep both tidy their rooms.
        (list.isShopping || item.assigneeId == assigneeId && item.due == due);
    final open = list.open.firstWhereOrNull(isSame);
    if (open != null) {
      final amount = line.amount;
      final isNew = amount != null && amount != open.amount;
      return (
        id: open.id,
        write: isNew ? _change(list.id, open, {'amount': amount}) : null,
      );
    }

    final fields = {
      'text': line.text,
      'amount': line.amount,
      'assigneeId': assigneeId,
      'dueAt': due == null ? null : dayToJson(due),
    };
    final done = list.isShopping ? list.done.firstWhereOrNull(isSame) : null;
    if (done != null) {
      final position = list.items.last.position + 1;
      return (
        id: done.id,
        write: _change(list.id, done, {
          ...fields,
          'done': false,
          'position': position,
        }),
      );
    }

    final id = const Uuid().v4();
    final at = timeToJson(clock.now());
    return (
      id: id,
      write: _write('POST', '/${list.id}/items', {
        'id': id,
        ...fields,
        'at': at,
      }),
    );
  }

  Future<void> tick(String listId, ListItem item, {required bool done}) =>
      change(listId, item, {'done': done});

  /// [fields] as in `docs/api/features.md`; what is not in it stays.
  Future<void> change(String listId, ListItem item, Json fields) =>
      _send(_change(listId, item, fields));

  /// Puts [item] between two others, or at one of the ends.
  Future<void> move(
    FamilyList list,
    ListItem item, {
    ListItem? after,
    ListItem? before,
  }) async {
    final position = switch ((after?.position, before?.position)) {
      (final above?, final below?) => (above + below) / 2,
      (final above?, null) => above + 1,
      (null, final below?) => below - 1,
      (null, null) => item.position,
    };
    final fits =
        (after == null || position > after.position) &&
        (before == null || position < before.position);
    if (fits) return change(list.id, item, {'position': position});

    // There is no number left between the two, so all get new ones.
    final order = [...list.items.where((one) => one.id != item.id)];
    final place = after == null
        ? order.indexWhere((one) => one.id == before!.id)
        : order.indexWhere((one) => one.id == after.id) + 1;
    order.insert(place, item);
    for (final (i, one) in order.indexed) {
      if (one.position != i + 1) {
        await change(list.id, one, {'position': i + 1});
      }
    }
  }

  /// Returns the item for [bringBack].
  Future<ListItem> remove(String listId, ListItem item) async {
    final at = _after(item.changedAt);
    final query = Uri(queryParameters: {'at': at}).query;
    await _send(_write('DELETE', '/$listId/items/${item.id}?$query'));
    return item.said({'at': at});
  }

  /// Takes everything that is ticked off the list. Returns it for [bringBack].
  Future<List<ListItem>> clearDone(FamilyList list) async {
    final done = list.done;
    final at = _after(
      done.map((item) => item.changedAt).fold(list.changedAt, _latest),
    );
    await _send(
      _write('POST', '/${list.id}/clear-done', {
        'itemIds': [for (final item in done) item.id],
        'at': at,
      }),
    );
    return [
      for (final item in done) item.said({'at': at}),
    ];
  }

  /// Puts back what was removed or cleared.
  Future<void> bringBack(String listId, List<ListItem> items) async {
    for (final item in items) {
      await change(listId, item, item.toJson());
    }
  }

  static ListWrite _change(String listId, ListItem item, Json fields) => _write(
    'PATCH',
    '/$listId/items/${item.id}',
    {...fields, 'at': _after(item.changedAt)},
  );

  static ListWrite _write(String method, String path, [Json? body]) =>
      (method: method, path: '/lists$path', body: body, at: clock.now());

  /// Now, but later than what this person has [seen], also when the clock is slow.
  static String _after(DateTime seen) => timeToJson(
    _latest(clock.now(), seen.add(const Duration(milliseconds: 1))),
  );

  static DateTime _latest(DateTime a, DateTime b) => a.isAfter(b) ? a : b;
}
