import 'package:collection/collection.dart';
import 'package:fambrella/features/lists/ui/list_row.dart';
import 'package:flutter/widgets.dart';

import '../../support/app.dart';

/// The line of an item, wherever it stands.
Finder findLine(String itemId) => find.descendant(
  of: find.byKey(ValueKey(itemId)),
  matching: find.byType(ListRow),
);

/// The lists of the family in `test/support/family.dart`, with a server that takes
/// changes like the real one.
class FakeLists {
  FakeLists(this.app, this.lists) {
    app.server
      ..on(
        'GET $familyPath/lists',
        (_) => listToJson([
          for (final list in lists)
            {
              ...list,
              'items': itemsOf(
                list.str('id'),
              ).sortedBy<num>((item) => item['position'] as num),
            },
        ]),
      )
      ..on(
        'GET $familyPath/lists/suggestions',
        (_) => listToJson([
          for (final text in usual) {'text': text},
        ]),
      )
      ..on('POST $familyPath/lists', (request) {
        final body = request.body! as Json;
        final list = listJson(
          body.str('id'),
          body.str('kind'),
          body.str('title'),
          const [],
        );
        lists.add(list);
        _teach(list);
        return list;
      });
    lists.forEach(_teach);
  }

  final TestApp app;
  final List<Json> lists;

  /// What the family usually buys.
  List<String> usual = const [];

  Json list(String id) => lists.firstWhere((list) => list['id'] == id);
  List<Json> itemsOf(String id) => (list(id)['items'] as List).cast<Json>();

  /// Somebody else has changed something.
  void change(String listId, void Function(List<Json> items) change) {
    change(itemsOf(listId));
    app.server.emit('list.changed', {'listId': listId});
  }

  void _teach(Json list) {
    final path = '$familyPath/lists/${list['id']}';
    app.server
      ..on('PATCH $path', (request) {
        list['title'] = (request.body! as Json)['title'];
        return list;
      })
      ..on('DELETE $path', (_) {
        lists.remove(list);
        return null;
      })
      ..on('POST $path/items', (request) {
        final body = request.body! as Json;
        final item = itemJson(
          body.str('id'),
          body.str('text'),
          position: 1000.0 + itemsOf(list.str('id')).length,
        );
        itemsOf(list.str('id')).add(item);
        _teachItem(list, item);
        return _said(item, body);
      })
      ..on('POST $path/clear-done', (request) {
        final ids = (request.body! as Json).strings('itemIds');
        itemsOf(list.str('id')).removeWhere(
          (item) => ids.contains(item['id']) && item['doneAt'] != null,
        );
        return null;
      });
    for (final item in itemsOf(list.str('id'))) {
      _teachItem(list, item);
    }
  }

  void _teachItem(Json list, Json item) {
    final items = itemsOf(list.str('id'));
    final path = '$familyPath/lists/${list['id']}/items/${item['id']}';
    app.server
      ..on('PATCH $path', (request) {
        if (!items.contains(item)) items.add(item);
        return _said(item, request.body! as Json);
      })
      ..on('DELETE $path', (_) {
        items.remove(item);
        return null;
      });
  }

  Json _said(Json item, Json body) {
    for (final key in const ['text', 'amount', 'assigneeId', 'dueAt']) {
      if (body.containsKey(key)) item[key] = body[key];
    }
    if (body.containsKey('position')) item['position'] = body['position'];
    if (body.containsKey('done')) {
      item['doneAt'] = body['done'] == true ? body['at'] : null;
      item['doneBy'] = body['done'] == true ? 'ayse' : null;
    }
    return item..['changedAt'] = body['at'];
  }
}

Json listJson(String id, String kind, String title, List<Json> items) => {
  'id': id,
  'kind': kind,
  'title': title,
  'changedAt': '2026-03-01T09:00:00.000Z',
  'items': [...items],
};

Json itemJson(
  String id,
  String text, {
  double position = 0,
  String? amount,
  String? who,
  int? inDays,
  Duration? doneAgo,
  String doneBy = 'kemal',
}) => {
  'id': id,
  'text': text,
  'amount': amount,
  'assigneeId': who,
  'dueAt': inDays == null
      ? null
      : dayToJson(
          DateTime(shotTime.year, shotTime.month, shotTime.day + inDays),
        ),
  'doneAt': doneAgo == null ? null : ago(doneAgo),
  'doneBy': doneAgo == null ? null : doneBy,
  'position': position,
  'changedAt': ago(doneAgo ?? const Duration(hours: 1)),
};

/// "Market" has the shopping for New Year's Eve on it, "Yapılacaklar" some things to do.
/// In English pictures the family writes English.
FakeLists teachLists(TestApp app, {List<Json>? lists}) {
  final isEnglish = app.look.language == FbLanguage.en;
  String t(String tr, String en) => isEnglish ? en : tr;
  var place = 0;
  Json item(
    String text, {
    String? amount,
    String? who,
    int? inDays,
    int? doneAgo,
  }) => itemJson(
    'item-${++place}',
    text,
    position: place.toDouble(),
    amount: amount,
    who: who,
    inDays: inDays,
    doneAgo: doneAgo == null ? null : Duration(minutes: doneAgo),
  );

  return FakeLists(
    app,
    lists ??
        [
          listJson(
            'market',
            'shopping',
            t('Yılbaşı alışverişi', 'New Year’s shopping'),
            [
              item(t('Hindi', 'Turkey'), amount: '4 kg'),
              item(t('Pirinç', 'Rice'), amount: '1 kg'),
              item(t('Nar', 'Pomegranates'), amount: '3'),
              item(t('Beyaz peynir', 'Feta'), amount: '500 g', doneAgo: 1),
              item(t('Maden suyu', 'Sparkling water'), amount: '6'),
              item(t('Yoğurt', 'Yogurt'), amount: '2 kg', doneAgo: 3),
              item(t('Kuruyemiş', 'Nuts'), amount: '500 g', who: 'mehmet'),
              item(t('Mum', 'Candles'), doneAgo: 6),
              item(t('Peçete', 'Napkins'), who: 'zeynep'),
            ],
          ),
          listJson('todo', 'tasks', t('Yapılacaklar', 'To do'), [
            item(
              t('Kombi servisini ara', 'Call the boiler service'),
              who: 'ayse',
              inDays: 0,
            ),
            item(
              t(
                'Eczaneden tansiyon ilacını al',
                'Pick up the blood pressure pills',
              ),
              who: 'mehmet',
              inDays: 1,
            ),
            item(
              t('Mandalina ve kestane al', 'Buy tangerines and chestnuts'),
              who: 'ayse',
              inDays: 0,
            ),
            item(t('Odanı topla', 'Tidy your room'), who: 'can', inDays: 1),
            item(
              t('Balkon kapısını tamir ettir', 'Get the balcony door fixed'),
            ),
            item(
              t('Dönem ödevini teslim et', 'Hand in the term paper'),
              who: 'zeynep',
              inDays: 5,
            ),
          ]),
        ],
  );
}
