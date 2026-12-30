import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/lists/data/lists_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// All lists of the family, with what is on them.
class ListsScreen extends ConsumerWidget {
  const ListsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    Future<void> create() async {
      final answer = await askForListName(context);
      if (answer == null) return;
      final id = await ref
          .read(listWriterProvider)
          .create(answer.kind, answer.title);
      if (!context.mounted) return;
      whenInFront(context, () => unawaited(context.push(Links.list(id))));
    }

    final answer = ref.watch(listsProvider);
    final lists = answer.hasError ? null : answer.valueOrNull?.value;
    return FbPage(
      title: l10n.listsTitle,
      onRefresh: () => ref.read(listsProvider.notifier).refresh(),
      actions: [
        if (lists?.isNotEmpty ?? false)
          FbIconButton(FbIcons.plus, label: l10n.listsNew, onPressed: create),
      ],
      bottom: lists?.isEmpty ?? false
          ? FbButton(l10n.listsNew, onPressed: create)
          : null,
      body: FbData(
        value: answer,
        onRetry: () => ref.invalidate(listsProvider),
        skeleton: const FbSkeletonRows(count: 2, avatar: false),
        isEmpty: (lists) => lists.isEmpty,
        empty: FbEmpty(
          picture: 'lists',
          title: l10n.listsNoneTitle,
          body: l10n.listsNoneBody,
        ),
        builder: (context, lists) =>
            FbGroup(children: [for (final list in lists) _ListEntry(list)]),
      ),
    );
  }
}

class _ListEntry extends StatelessWidget {
  const _ListEntry(this.list);

  final FamilyList list;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final open = list.isShopping
        ? list.open
        // What has to be done next says most.
        : list.open.sortedBy((item) => item.due ?? DateTime(9999));
    return FbRow(
      icon: list.isShopping ? FbIcons.basket : FbIcons.listChecks,
      title: list.title,
      subtitle: open.isEmpty
          ? list.isShopping
                ? l10n.listsNothingNeeded
                : l10n.listsNothingToDo
          : open.take(3).map((item) => item.text).join(context.format.comma),
      // Always at the end of the line, also next to several lines of words.
      trailing: open.isEmpty
          ? null
          : Text(
              context.format.number(open.length),
              style: context.type.caption.tabular.tinted(
                context.colors.inkSoft,
              ),
            ),
      onTap: () => context.push(Links.list(list.id)),
    );
  }
}
