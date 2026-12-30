import 'dart:convert';

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/lists/amounts.dart';
import 'package:fambrella/modules/lists/edge_to_edge.dart';
import 'package:fambrella/modules/lists/family_list.dart';
import 'package:fambrella/modules/lists/item_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Lines that somebody has written, with who has to do them and when.
typedef AddLines =
    void Function(List<ListLine> lines, {String? assigneeId, DateTime? due});

/// Where one writes on a list, like on paper: type, enter, type, enter. Above it stand
/// the usual things to touch, and for a to-do list who and when.
class ListField extends ConsumerStatefulWidget {
  const ListField({
    required this.list,
    required this.usual,
    required this.onAdd,
    this.isWriting = false,
    super.key,
  });

  final FamilyList list;

  /// What the family usually writes on such a list, the most frequent first.
  final List<String> usual;

  /// Begins with the keyboard, and with today.
  final bool isWriting;
  final AddLines onAdd;

  @override
  ConsumerState<ListField> createState() => _ListFieldState();
}

class _ListFieldState extends ConsumerState<ListField> {
  final _text = TextEditingController();
  final _focus = FocusNode();

  /// Stay for the next lines too, until the person has finished writing.
  String? _assigneeId;
  DateTime? _due;
  bool _isChoosingDay = false;

  @override
  void initState() {
    super.initState();
    if (widget.isWriting) _due = ref.read(dayProvider);
    _focus.addListener(_onFocus);
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onFocus() => setState(() {
    if (_focus.hasFocus || _isChoosingDay) return;
    _assigneeId = null;
    _due = null;
  });

  List<String> get _usual => [
    ...widget.usual,
    if (widget.list.isShopping) ...context.l10n.listsFirstItems.split('|'),
  ];

  ListLine _read(String typed) => widget.list.isShopping
      ? splitAmount(
          typed,
          context.language,
          known: [for (final item in widget.list.items) item.text, ..._usual],
        )
      : (text: typed.trim(), amount: null);

  void _add(List<ListLine> lines) {
    if (lines.isNotEmpty) {
      widget.onAdd(lines, assigneeId: _assigneeId, due: _due);
    }
    _text.clear();
    setState(() {});
  }

  void _submit() {
    if (_text.text.trim().isEmpty) return;
    _add([_read(_text.text)]);
    // The keyboard stays for the next line.
    _focus.requestFocus();
  }

  void _onChanged(String text) {
    // Somebody has pasted a list from a message.
    if (text.contains('\n')) {
      _add([
        for (final line in LineSplitter.split(text))
          if (line.replaceFirst(_bullet, '').trim() case final words
              when words.isNotEmpty)
            _read(
              words.length > _longest ? words.substring(0, _longest) : words,
            ),
      ]);
    } else {
      setState(() {});
    }
  }

  /// As much as the server takes.
  static const _longest = 200;
  static final _bullet = RegExp(
    r'^\s*(?:[-–—•*·▪◦☐□✓✔]|\[[ xX]?\]|\d{1,2}[.)])\s+',
  );

  @override
  Widget build(BuildContext context) {
    final chips = widget.list.isShopping ? _offers() : _details();
    final submit = context.l10n.coreAdd;
    return EdgeToEdge(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (chips.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: FbChipRow(chosen: null, children: chips),
            ),
          Padding(
            // Stays the same field when the chips come, and keeps the keyboard.
            key: const ValueKey('field'),
            padding: FbSpace.page,
            child: FbTextField(
              controller: _text,
              focusNode: _focus,
              autofocus: widget.isWriting,
              hint: submit,
              // While it is empty, the hint says the same.
              spokenLabel: _text.text.isEmpty ? null : submit,
              keyboardType: TextInputType.text,
              textInputAction: TextInputAction.next,
              minLines: 1,
              maxLines: 4,
              inputFormatters: [
                TextInputFormatter.withFunction(
                  (before, now) =>
                      now.text.length <= _longest || now.text.contains('\n')
                      ? now
                      : before,
                ),
              ],
              onChanged: _onChanged,
              onSubmitted: (_) => _submit(),
              trailing: _text.text.trim().isEmpty
                  ? null
                  : FbIconButton(
                      FbIcons.plus,
                      label: submit,
                      onPressed: _submit,
                    ),
            ),
          ),
        ],
      ),
    );
  }

  /// What the family usually buys and what is not on the list yet.
  List<Widget> _offers() {
    if (!_focus.hasFocus && widget.list.open.isNotEmpty) return const [];
    final language = context.language;
    final typed = _read(_text.text);
    final offers = <String>[];
    for (final text in _usual) {
      final isThere =
          offers.any((other) => isSameText(other, text, language)) ||
          widget.list.open.any((item) => isSameText(item.text, text, language));
      if (!isThere && hasWordLike(text, typed.text, language)) offers.add(text);
      if (offers.length == 12) break;
    }
    return [
      for (final text in offers)
        FbChip(
          label: text,
          onTap: () => _add([(text: text, amount: typed.amount)]),
        ),
    ];
  }

  /// When and who, while somebody is writing down what there is to do.
  List<Widget> _details() {
    if (!_focus.hasFocus && !_isChoosingDay) return const [];
    return [
      ...dayChips(
        context,
        today: ref.watch(dayProvider),
        selected: _due,
        onSelected: (day) => setState(() => _due = day == _due ? null : day),
        whileChoosing: (choosing) async {
          _isChoosingDay = true;
          await choosing;
          if (!mounted) return;
          _isChoosingDay = false;
          _focus.requestFocus();
        },
      ),
      for (final member in ref.watch(familyNowProvider)?.active ?? <Member>[])
        FbChip(
          leading: MemberAvatar(member, size: 24, showState: false),
          label: member.firstName,
          selected: member.id == _assigneeId,
          onTap: () => setState(
            () => _assigneeId = member.id == _assigneeId ? null : member.id,
          ),
        ),
    ];
  }
}
