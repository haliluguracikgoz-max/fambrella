import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/lists/data/family_list.dart';
import 'package:fambrella/features/lists/data/list_writes.dart';
import 'package:fambrella/features/lists/data/lists_providers.dart';
import 'package:fambrella/features/lists/ui/list_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// From the "+" of Bugün: the first to-do list of the family, ready to write something
/// down for today. A family that has none gets one.
class NewTaskScreen extends ConsumerStatefulWidget {
  const NewTaskScreen({super.key});

  @override
  ConsumerState<NewTaskScreen> createState() => _NewTaskScreenState();
}

class _NewTaskScreenState extends ConsumerState<NewTaskScreen> {
  /// Once found it stays, whatever happens to the other lists.
  String? _id;
  bool _isCreating = false;

  void _create() {
    if (_isCreating) return;
    _isCreating = true;
    final title = context.l10n.listsKindTasks;
    unawaited(ref.read(listWriterProvider).create(ListKind.tasks, title));
  }

  @override
  Widget build(BuildContext context) {
    final lists = ref.watch(listsProvider);
    final known = lists.hasError ? null : lists.valueOrNull?.value;
    _id ??= known?.firstWhereOrNull((list) => !list.isShopping)?.id;
    if (_id case final id?) return ListScreen(id: id, isWriting: true);
    if (known != null) scheduleMicrotask(_create);
    return FbPage(
      title: context.l10n.listsKindTasks,
      body: FbData(
        value: lists,
        onRetry: () => ref.invalidate(listsProvider),
        builder: (_, _) => const SizedBox(),
      ),
    );
  }
}
