import 'dart:async';

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/lists/chip_line.dart';
import 'package:fambrella/modules/lists/family_list.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// What somebody is changing about an item.
class ItemDraft {
  ItemDraft(this.item)
    : text = item.text,
      amount = item.amount ?? '',
      assigneeId = item.assigneeId,
      due = item.due;

  final ListItem item;
  String text;
  String amount;
  String? assigneeId;
  DateTime? due;

  /// Only what is different now, so that the words of others about the rest stay.
  Json get changes {
    final text = this.text.trim();
    final amount = this.amount.trim();
    return {
      if (text.isNotEmpty && text != item.text) 'text': text,
      if (amount != (item.amount ?? ''))
        'amount': amount.isEmpty ? null : amount,
      if (assigneeId != item.assigneeId) 'assigneeId': assigneeId,
      if (due != item.due) 'dueAt': due == null ? null : dayToJson(due!),
    };
  }
}

/// What, how much, who and when. Whatever way it is closed, the changes stay in the
/// [draft]. Returns true when the item is to be taken off the list.
class ItemSheet extends StatefulWidget {
  const ItemSheet({required this.kind, required this.draft, super.key});

  final ListKind kind;
  final ItemDraft draft;

  @override
  State<ItemSheet> createState() => _ItemSheetState();
}

class _ItemSheetState extends State<ItemSheet> {
  late final _draft = widget.draft;
  late final _text = TextEditingController(text: _draft.text);
  late final _amount = TextEditingController(text: _draft.amount);

  @override
  void dispose() {
    _text.dispose();
    _amount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      actions: [
        FbButton(l10n.coreDone, onPressed: () => Navigator.pop(context, false)),
        FbButton.destructive(
          l10n.listsRemove,
          expand: true,
          onPressed: () => Navigator.pop(context, true),
        ),
      ],
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 20,
          children: [
            Padding(
              padding: FbSpace.page,
              child: FbTextField(
                controller: _text,
                label: l10n.listsWhat,
                keyboardType: TextInputType.text,
                textInputAction: TextInputAction.done,
                maxLines: 4,
                minLines: 1,
                maxLength: 200,
                onChanged: (text) => _draft.text = text,
              ),
            ),
            if (widget.kind == ListKind.shopping)
              Padding(
                padding: FbSpace.page,
                child: FbTextField(
                  controller: _amount,
                  label: l10n.listsHowMuch,
                  textInputAction: TextInputAction.done,
                  textCapitalization: TextCapitalization.none,
                  maxLength: 40,
                  onChanged: (amount) => _draft.amount = westernDigits(amount),
                ),
              ),
            _Question(
              l10n.listsWho,
              PeopleChips(
                selected: _draft.assigneeId,
                onSelected: (id) => setState(() => _draft.assigneeId = id),
              ),
            ),
            _Question(
              l10n.listsWhen,
              DayChips(
                selected: _draft.due,
                onSelected: (day) => setState(() => _draft.due = day),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _Question extends StatelessWidget {
  const _Question(this.question, this.answers);

  final String question;
  final Widget answers;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: FbSpace.page,
        child: Semantics(
          header: true,
          child: Text(
            question,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ),
      const SizedBox(height: 2),
      answers,
    ],
  );
}

/// Everybody in the family, and "it does not matter who". A large family stands in one
/// line, so that the next question stays in sight.
class PeopleChips extends ConsumerWidget {
  const PeopleChips({
    required this.selected,
    required this.onSelected,
    super.key,
  });

  final String? selected;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final members = ref.watch(familyNowProvider)?.active ?? const <Member>[];
    final people = [
      for (final member in members)
        PersonChip(
          member,
          selected: member.id == selected,
          onTap: () => onSelected(member.id),
        ),
    ];
    final anyone = FbChip(
      label: context.l10n.listsAnyone,
      selected: selected == null,
      onTap: () => onSelected(null),
    );
    return members.length > 6
        ? ChipLine(
            chosen: 1 + members.indexWhere((member) => member.id == selected),
            children: [anyone, ...people],
          )
        : Padding(
            padding: FbSpace.page,
            child: FbChips(children: [...people, anyone]),
          );
  }
}

class PersonChip extends StatelessWidget {
  const PersonChip(
    this.member, {
    required this.selected,
    required this.onTap,
    super.key,
  });

  final Member member;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => FbChip(
    leading: MemberAvatar(member, size: 24, showState: false),
    label: member.firstName,
    selected: selected,
    onTap: onTap,
  );
}

/// Today, tomorrow, another day, or some time.
class DayChips extends ConsumerWidget {
  const DayChips({required this.selected, required this.onSelected, super.key});

  final DateTime? selected;
  final ValueChanged<DateTime?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: FbSpace.page,
    child: FbChips(
      children: [
        ...dayChips(
          context,
          today: ref.watch(dayProvider),
          selected: selected,
          onSelected: onSelected,
        ),
        FbChip(
          label: context.l10n.listsSomeTime,
          selected: selected == null,
          onTap: () => onSelected(null),
        ),
      ],
    ),
  );
}

/// The chips for today, tomorrow and a day from the calendar.
List<Widget> dayChips(
  BuildContext context, {
  required DateTime today,
  required DateTime? selected,
  required ValueChanged<DateTime?> onSelected,
  Future<void> Function(Future<void> choosing)? whileChoosing,
}) {
  final format = context.format;
  final tomorrow = DateTime(today.year, today.month, today.day + 1);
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
