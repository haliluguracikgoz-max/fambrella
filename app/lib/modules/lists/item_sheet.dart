import 'dart:async';

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/app_off_row.dart';
import 'package:fambrella/modules/lists/amounts.dart';
import 'package:fambrella/modules/lists/family_list.dart';
import 'package:fambrella/modules/people_picker.dart';
import 'package:fambrella/modules/title_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// What is different now, so that the words of others about the rest stay, or that the
/// item comes off the list.
typedef ItemAnswer = ({Json changes, bool isRemoved});

/// One line of a list, opened: its words, the day of a task, and who does it. Answers
/// with an [ItemAnswer], or null when somebody closes it.
class ItemSheet extends ConsumerStatefulWidget {
  const ItemSheet({
    required this.kind,
    required this.item,
    required this.usual,
    super.key,
  });

  final ListKind kind;
  final ListItem item;

  /// What the family usually writes on such a list.
  final List<String> usual;

  @override
  ConsumerState<ItemSheet> createState() => _ItemSheetState();
}

class _ItemSheetState extends ConsumerState<ItemSheet> {
  late final _line = TextEditingController(
    text: [widget.item.text, if (_isShopping) ?widget.item.amount].join(' '),
  );
  late String? _assigneeId = widget.item.assigneeId;
  late DateTime? _due = widget.item.due;

  bool get _isShopping => widget.kind == ListKind.shopping;

  @override
  void dispose() {
    _line.dispose();
    super.dispose();
  }

  /// A thing to buy stands there with its amount, as one writes it.
  ListLine get _written {
    final line = _line.text.trim();
    final amount = widget.item.amount;
    if (!_isShopping) return (text: line, amount: amount);
    // It is still there, however it was written.
    if (amount != null && line.endsWith(' $amount')) {
      final text = line.substring(0, line.length - amount.length).trim();
      return (text: text, amount: amount);
    }
    return splitAmount(
      line,
      context.language,
      known: [widget.item.text, ...widget.usual],
    );
  }

  void _save() {
    final ListItem(:text, :amount, :assigneeId, :due) = widget.item;
    final written = _written;
    final ItemAnswer answer = (
      changes: {
        if (written.text != text) 'text': written.text,
        if (written.amount != amount) 'amount': written.amount,
        if (_assigneeId != assigneeId) 'assigneeId': _assigneeId,
        if (_due != due) 'dueAt': _due == null ? null : dayToJson(_due!),
      },
      isRemoved: false,
    );
    Navigator.pop(context, answer);
  }

  void _remove() {
    const ItemAnswer answer = (changes: {}, isRemoved: true);
    Navigator.pop(context, answer);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final assignee = family?.member(_assigneeId ?? '');
    return FbSheet(
      actions: [
        FbButton(
          l10n.coreSave,
          onPressed: _line.text.trim().isEmpty ? null : _save,
        ),
        FbButton.destructive(
          l10n.listsRemove,
          expand: true,
          onPressed: _remove,
        ),
      ],
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
          child: TitleField(
            controller: _line,
            hint: l10n.listsWhat,
            maxLength: 200,
            onChanged: (_) => setState(() {}),
          ),
        ),
        if (!_isShopping)
          Padding(
            padding: const EdgeInsets.only(top: 4, bottom: 20),
            child: _DayLine(
              selected: _due,
              onSelected: (day) => setState(() => _due = day),
            ),
          ),
        if (family != null)
          PeoplePicker(
            family: family,
            chosen: {?_assigneeId},
            oneAtMost: true,
            onChanged: (chosen) =>
                setState(() => _assigneeId = chosen.firstOrNull),
          ),
        if (assignee != null && assignee.hearsNothing)
          Padding(
            padding: const EdgeInsets.only(top: FbSpace.item),
            child: AppOffRow(
              assignee,
              title: l10n.listsNotTold(
                name: context.format.isolate(assignee.name),
              ),
            ),
          ),
      ],
    );
  }
}

/// Today, tomorrow, another day, or some time.
class _DayLine extends ConsumerWidget {
  const _DayLine({required this.selected, required this.onSelected});

  final DateTime? selected;
  final ValueChanged<DateTime?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final today = ref.watch(dayProvider);
    final days = [today, _dayAfter(today)];
    return FbChipRow(
      chosen: selected == null
          ? days.length + 1
          : days.contains(selected)
          ? days.indexOf(selected!)
          : days.length,
      children: [
        ...dayChips(
          context,
          today: today,
          selected: selected,
          onSelected: onSelected,
        ),
        FbChip(
          label: context.l10n.listsSomeTime,
          selected: selected == null,
          onTap: () => onSelected(null),
        ),
      ],
    );
  }
}

DateTime _dayAfter(DateTime day) => DateTime(day.year, day.month, day.day + 1);

/// The chips for today, tomorrow and a day from the calendar.
List<Widget> dayChips(
  BuildContext context, {
  required DateTime today,
  required DateTime? selected,
  required ValueChanged<DateTime?> onSelected,
  Future<void> Function(Future<void> choosing)? whileChoosing,
}) {
  final format = context.format;
  final tomorrow = _dayAfter(today);
  final other = selected == today || selected == tomorrow ? null : selected;
  return [
    for (final day in [today, tomorrow])
      FbChip(
        label: format.sentence(format.day(day)),
        selected: selected == day,
        onTap: () => onSelected(day),
      ),
    FbChip(
      label: other == null
          ? context.l10n.listsOtherDay
          : format.shortDate(other),
      selected: other != null,
      onTap: () {
        final choosing =
            showFbDatePicker(
              context,
              initial: other ?? tomorrow,
              first: other != null && other.isBefore(today) ? other : today,
              last: DateTime(today.year + 2, today.month, today.day),
              title: context.l10n.listsWhen,
            ).then((day) {
              if (day != null && day != selected) onSelected(day);
            });
        unawaited(whileChoosing?.call(choosing) ?? choosing);
      },
    ),
  ];
}
