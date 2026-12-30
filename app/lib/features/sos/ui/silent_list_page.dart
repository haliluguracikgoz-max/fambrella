import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/sos/data/silent_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A silent SOS while it runs. It is the page of every shopping list, so there is nothing
/// about it that somebody could notice. Three of its rows speak to the person in danger,
/// and holding its name leads to the end.
class SilentListPage extends ConsumerWidget {
  const SilentListPage({required this.id, super.key});

  /// Of the SOS.
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) => ListPage(
    list: AsyncData(Cached(ref.watch(silentListProvider(id)), at: clock.now())),
    writer: ListWriter(
      (write) async => ref.read(silentListProvider(id).notifier).write(write),
    ),
    // As long as the server takes for a real one.
    onRefresh: () => Future<void>.delayed(const Duration(milliseconds: 600)),
    onTitleHeld: () => unawaited(context.push('${Links.sos(id)}/end')),
  );
}
