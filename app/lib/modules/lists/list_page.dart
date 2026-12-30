import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/lists/amounts.dart';
import 'package:fambrella/modules/lists/family_list.dart';
import 'package:fambrella/modules/lists/gliding_rows.dart';
import 'package:fambrella/modules/lists/item_sheet.dart';
import 'package:fambrella/modules/lists/list_field.dart';
import 'package:fambrella/modules/lists/list_row.dart';
import 'package:fambrella/modules/lists/list_writer.dart';
import 'package:fambrella/modules/lists/name_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The page of a shopping or to-do list: what is open, below it what is in the basket or
/// done, and at the bottom the field where everybody writes.
///
/// A silent SOS hides behind this very page. So it does not know where its list comes
/// from or where the changes go, and nothing on it may ever show which of the two it is,
/// neither to the eye nor to a screen reader.
class ListPage extends ConsumerStatefulWidget {
  const ListPage({
    required this.list,
    required this.writer,
    required this.onRefresh,
    this.usual = const [],
    this.isWriting = false,
    this.onTitleHeld,
    super.key,
  });

  final AsyncValue<Cached<FamilyList>> list;

  /// Takes every change. What comes of it has to come back as the next [list].
  final ListWriter writer;

  /// Pulled down, or trying again after an error.
  final Future<void> Function() onRefresh;

  /// What the family usually writes on such a list, the most frequent first.
  final List<String> usual;

  /// Somebody has come to write something down for today.
  final bool isWriting;

  /// See [FbPage.onTitleHeld].
  final VoidCallback? onTitleHeld;

  @override
  ConsumerState<ListPage> createState() => _ListPageState();
}

class _ListPageState extends ConsumerState<ListPage> {
  final _rows = GlobalKey<GlidingRowsState>();

  /// What this person has just ticked or brought back, as it was before. It keeps its
  /// place for a moment, so that nothing moves away under a finger.
  final _resting = <String, ListItem>{};
  Timer? _settling;

  /// Was written again although it is there already.
  String? _lit;
  Timer? _lighting;

  @override
  void dispose() {
    _settling?.cancel();
    _lighting?.cancel();
    super.dispose();
  }

  FamilyList? get _list =>
      widget.list.hasError ? null : widget.list.valueOrNull?.value;

  void _tick(FamilyList list, ListItem item, {required bool done}) {
    HapticFeedback.selectionClick();
    setState(() => _resting.putIfAbsent(item.id, () => item));
    _settling?.cancel();
    _settling = Timer(
      const Duration(milliseconds: 1200),
      () => setState(_resting.clear),
    );
    unawaited(widget.writer.tick(list.id, item, done: done));
  }

  Future<void> _add(
    List<ListLine> lines, {
    String? assigneeId,
    DateTime? due,
  }) async {
    final list = _list;
    if (list == null) return;
    final ids = await widget.writer.put(
      list,
      lines,
      context.language,
      assigneeId: assigneeId,
      due: due,
    );
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted) return;
    _rows.currentState?.reveal(ids.last);
    final fresh = ids.toSet().difference({
      for (final item in list.open) item.id,
    });
    if (fresh.isEmpty) _light(ids.last);
    if (fresh.length < 2) return;
    _offerUndo(context.l10n.listsAdded(n: fresh.length), () async {
      for (final item in _list?.items ?? <ListItem>[]) {
        if (fresh.contains(item.id)) await widget.writer.remove(list.id, item);
      }
    });
  }

  void _light(String id) {
    setState(() => _lit = id);
    _lighting?.cancel();
    _lighting = Timer(
      const Duration(milliseconds: 1200),
      () => setState(() => _lit = null),
    );
  }

  void _move(String id, {String? after, String? before}) {
    final list = _list;
    final item = list?.item(id);
    if (list == null || item == null) return;
    unawaited(
      widget.writer.move(
        list,
        item,
        after: after == null ? null : list.item(after),
        before: before == null ? null : list.item(before),
      ),
    );
  }

  Future<void> _edit(String id) async {
    final list = _list;
    final item = list?.item(id);
    if (list == null || item == null) return;
    FocusScope.of(context).unfocus();
    final draft = ItemDraft(item);
    final isRemoved = await showFbSheet<bool>(
      context,
      builder: (_) => ItemSheet(kind: list.kind, draft: draft),
    );
    // Somebody else may have changed it in the meantime.
    final now = _list?.item(id) ?? item;
    if (isRemoved ?? false) {
      final removed = await widget.writer.remove(list.id, now);
      if (!mounted) return;
      _offerUndo(
        context.l10n.listsRemoved,
        () => widget.writer.bringBack(list.id, [removed]),
      );
    } else if (draft.changes case final changes when changes.isNotEmpty) {
      await widget.writer.change(list.id, now, changes);
    }
  }

  Future<void> _clear(FamilyList list) async {
    final cleared = await widget.writer.clearDone(list);
    if (!mounted) return;
    _offerUndo(
      list.isShopping
          ? context.l10n.listsBasketEmptied
          : context.l10n.listsDoneCleared,
      () => widget.writer.bringBack(list.id, cleared),
    );
  }

  void _offerUndo(String text, Future<void> Function() undo) => showFbToast(
    context,
    text,
    actionLabel: context.l10n.listsUndo,
    onAction: () => unawaited(undo()),
  );

  Future<void> _openMenu(FamilyList list) => showFbSheet<void>(
    context,
    builder: (sheet) {
      final l10n = sheet.l10n;
      void close(Future<void> Function() then) {
        Navigator.pop(sheet);
        unawaited(then());
      }

      return FbSheet(
        title: list.title,
        children: [
          FbGroup(
            footer: list.items.isEmpty ? null : l10n.listsHoldHint,
            children: [
              FbRow(
                icon: FbIcons.pencilSimple,
                title: l10n.listsRename,
                chevron: false,
                onTap: () => close(() => _rename(list)),
              ),
              if (list.done.isNotEmpty)
                FbRow(
                  icon: list.isShopping ? FbIcons.basket : FbIcons.broom,
                  title: list.isShopping
                      ? l10n.listsEmptyBasket
                      : l10n.listsClearDone,
                  chevron: false,
                  onTap: () => close(() => _clear(list)),
                ),
              FbRow(
                icon: FbIcons.trash,
                title: l10n.listsDelete,
                titleColor: sheet.colors.sosText,
                chevron: false,
                onTap: () => close(() => _delete(list)),
              ),
            ],
          ),
        ],
      );
    },
  );

  Future<void> _rename(FamilyList list) async {
    final answer = await askForListName(context, list: list);
    if (answer == null || answer.title == list.title) return;
    await widget.writer.rename(_list ?? list, answer.title);
  }

  Future<void> _delete(FamilyList list) async {
    final l10n = context.l10n;
    final isSure = await confirmFb(
      context,
      title: l10n.listsDeleteTitle,
      message: l10n.listsDeleteBody,
      action: l10n.listsDelete,
      destructive: true,
    );
    if (!isSure || !mounted) return;
    fbGoBack(context);
    await widget.writer.delete(list);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final list = _list;
    return FbLiveBuilder(
      every: const Duration(minutes: 1),
      builder: (context) {
        final shopper = list == null || family == null
            ? null
            : family.member(
                list.shopper(now: clock.now(), meId: family.myId) ?? '',
              );
        return FbPage(
          title:
              list?.title ??
              (widget.list.hasError ? null : l10n.listsListTitle),
          // Always there, so that the title also feels the same when nobody listens.
          onTitleHeld: () => widget.onTitleHeld?.call(),
          subtitle: shopper == null
              ? null
              : l10n.listsOutShopping(
                  name: context.format.isolate(shopper.firstName),
                ),
          onRefresh: widget.onRefresh,
          actions: [
            if (list != null)
              FbIconButton(
                FbIcons.dotsThree,
                label: l10n.coreMore,
                onPressed: () => _openMenu(list),
              ),
          ],
          bottom: list == null
              ? null
              : ListField(
                  list: list,
                  usual: widget.usual,
                  isWriting: widget.isWriting,
                  onAdd: _add,
                ),
          body: FbData(
            value: widget.list,
            onRetry: widget.onRefresh,
            skeleton: const _Skeleton(),
            isEmpty: (list) => list.items.isEmpty,
            empty: FbEmpty(
              picture: 'lists',
              title: list?.kind == ListKind.tasks
                  ? l10n.listsTodoTitle
                  : l10n.listsNeedTitle,
              body: l10n.listsEverybodySees,
            ),
            builder: (context, list) => GlidingRows(
              key: _rows,
              rows: _rowsOf(context, list, family),
              onMove: _move,
              onHold: _edit,
            ),
          ),
        );
      },
    );
  }

  List<GlidingRow> _rowsOf(
    BuildContext context,
    FamilyList list,
    FamilyState? family,
  ) {
    final l10n = context.l10n;
    bool isSunk(ListItem item) => (_resting[item.id] ?? item).isDone;
    DateTime sunkAt(ListItem item) => (_resting[item.id] ?? item).doneAt!;
    final sunk = list.items
        .where(isSunk)
        .sorted((a, b) => sunkAt(b).compareTo(sunkAt(a)));
    final open = [...list.items.whereNot(isSunk)];

    return [
      for (final (i, (:day, :title, :items)) in _groupsOf(
        open,
        list,
      ).indexed) ...[
        if (title != null)
          GlidingRow(
            id: 'title $day',
            child: _Caption(title, above: i == 0 ? 4 : FbSpace.group),
          ),
        for (final (j, item) in items.indexed)
          _row(list, item, family, group: '$day', hasLine: j > 0),
      ],
      if (sunk.isNotEmpty)
        GlidingRow(
          id: 'title done',
          child: _Caption(
            list.isShopping ? l10n.listsBasket : l10n.listsDone,
            above: open.isEmpty ? 4 : FbSpace.x6,
          ),
        ),
      for (final item in sunk) _row(list, item, family, isSunk: true),
      if (sunk.isNotEmpty)
        GlidingRow(
          id: 'clear',
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: Padding(
              // Its words stand below the others.
              padding: const EdgeInsetsDirectional.only(
                start: ListRow.words - 14,
                top: 4,
              ),
              child: FbButton.quiet(
                list.isShopping ? l10n.listsEmptyBasket : l10n.listsClearDone,
                dense: true,
                onPressed: () => _clear(list),
              ),
            ),
          ),
        ),
    ];
  }

  /// Things to do stand below their day, as soon as one of them has a day.
  List<({DateTime? day, String? title, List<ListItem> items})> _groupsOf(
    List<ListItem> open,
    FamilyList list,
  ) {
    if (list.isShopping || open.every((item) => item.due == null)) {
      return [(day: null, title: null, items: open)];
    }
    final format = context.format;
    final today = ref.watch(dayProvider);
    final byDay = groupBy(open, (item) {
      final due = item.due;
      return due != null && due.isBefore(today) ? today : due;
    });
    return [
      for (final day in byDay.keys.nonNulls.sorted((a, b) => a.compareTo(b)))
        (day: day, title: format.sentence(format.day(day)), items: byDay[day]!),
      if (byDay[null] case final items?)
        (day: null, title: context.l10n.listsSomeTime, items: items),
    ];
  }

  GlidingRow _row(
    FamilyList list,
    ListItem item,
    FamilyState? family, {
    bool isSunk = false,
    bool hasLine = false,
    String? group,
  }) {
    final l10n = context.l10n;
    final format = context.format;
    final assignee = item.assigneeId == null
        ? null
        : family?.member(item.assigneeId!);
    final isLate = item.due?.isBefore(ref.watch(dayProvider)) ?? false;
    // On a to-do list the day stands above, unless it has passed.
    final hasNote = item.due != null && !isSunk && (list.isShopping || isLate);
    return GlidingRow(
      id: item.id,
      group: group,
      child: ListRow(
        text: item.text,
        amount: item.amount,
        note: hasNote ? format.sentence(format.day(item.due!)) : null,
        isLate: isLate,
        isDone: item.isDone,
        isSunk: isSunk,
        hasLine: hasLine,
        isLit: item.id == _lit,
        onTick: (done) => _tick(list, item, done: done),
        onOpen: list.isShopping || isSunk ? null : () => _edit(item.id),
        spokenTrailing: isSunk ? null : assignee?.name,
        trailing: isSunk
            ? null
            : assignee != null
            ? MemberAvatar(assignee, size: 28, showState: false)
            : list.isShopping
            ? null
            : Text(
                l10n.listsWho,
                style: context.type.caption.tinted(context.colors.inkSoft),
              ),
      ),
    );
  }
}

class _Caption extends StatelessWidget {
  const _Caption(this.text, {required this.above});

  final String text;
  final double above;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(top: above, bottom: 4),
    child: Semantics(
      header: true,
      child: Text(
        text,
        style: context.type.caption.tinted(context.colors.inkSoft),
      ),
    ),
  );
}

class _Skeleton extends StatelessWidget {
  const _Skeleton();

  @override
  Widget build(BuildContext context) => FbSkeletonPulse(
    child: Column(
      children: [
        for (final width in const [96.0, 148.0, 72.0, 124.0, 108.0])
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
            child: Row(
              spacing: 14,
              children: [
                const FbSkeleton.circle(26),
                FbSkeleton(width: width),
              ],
            ),
          ),
      ],
    ),
  );
}
