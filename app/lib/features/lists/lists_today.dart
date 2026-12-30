import 'dart:async';

import 'package:fambrella/features/lists/data/family_list.dart';
import 'package:fambrella/features/lists/data/list_writes.dart';
import 'package:fambrella/features/lists/data/lists_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// What I have to do today or should have done before, also what nobody has taken, and
/// what I have done today.
TodayItems listsToday(BuildContext context, WidgetRef ref) {
  final format = context.format;
  final today = ref.watch(dayProvider);
  final me = ref.watch(meProvider);

  bool isForToday(ListItem item) {
    final due = item.due;
    if (due == null || due.isAfter(today)) return false;
    if (item.assigneeId != null && item.assigneeId != me?.id) return false;
    return item.doneAt?.toLocal().isAfter(today) ?? true;
  }

  return TodayItems.from(
    ref.watch(listsProvider),
    (lists) => [
      for (final list in lists)
        for (final item in list.items.where(isForToday))
          TodayItem(
            id: 'task-${item.id}',
            title: [item.text, ?item.amount].join(' '),
            detail: item.due!.isBefore(today)
                ? '${format.sentence(format.day(item.due!))} · ${list.title}'
                : list.title,
            status: item.isDone ? TodayStatus.done : TodayStatus.open,
            onTick: (done) => unawaited(
              ref.read(listWriterProvider).tick(list.id, item, done: done),
            ),
            onTap: () => context.push(Links.list(list.id)),
          ),
    ],
    refresh: () => ref.read(listsProvider.notifier).refresh(),
  );
}
