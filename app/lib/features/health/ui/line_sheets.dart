import 'dart:math' as math;

import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/card_sheet.dart';
import 'package:fambrella/features/health/ui/health_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Which blood group. A wrong one is worse than none, so nothing is chosen by a single
/// tap and "I don't know" is a choice like the others.
class BloodSheet extends StatefulWidget {
  const BloodSheet(this.memberId, this.card, {super.key});

  final String memberId;
  final HealthCard card;

  @override
  State<BloodSheet> createState() => _BloodSheetState();
}

class _BloodSheetState extends State<BloodSheet> {
  late String? _type = widget.card.bloodType;

  /// Nobody has chosen anything while the group is empty and stays it.
  late bool _isChosen = _type != null;

  Widget _choice(String? type, {EdgeInsetsGeometry padding = FbSpace.page}) =>
      FbChoiceRow(
        padding: padding,
        title: type == null
            ? context.l10n.healthBloodUnknown
            : context.format.bloodGroup(type),
        selected: _isChosen && _type == type,
        onTap: () => setState(() {
          _type = type;
          _isChosen = true;
        }),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return CardSheet(
      memberId: widget.memberId,
      title: l10n.healthBlood,
      message: l10n.healthBloodSure,
      save: _isChosen ? (card) => card.change(bloodType: () => _type) : null,
      children: [
        for (final letters in const ['A', 'B', 'AB', '0'])
          Row(
            children: [
              for (final (sign, padding) in const [
                ('+', EdgeInsetsDirectional.only(start: FbSpace.margin)),
                ('-', EdgeInsetsDirectional.only(end: FbSpace.margin)),
              ])
                Expanded(child: _choice('$letters$sign', padding: padding)),
            ],
          ),
        _choice(null),
      ],
    );
  }
}

/// Several things, one in each line: allergies or conditions.
class ThingsSheet extends StatefulWidget {
  ThingsSheet.allergies(this.memberId, HealthCard card, {super.key})
    : _isAllergies = true,
      before = card.allergies;
  ThingsSheet.conditions(this.memberId, HealthCard card, {super.key})
    : _isAllergies = false,
      before = card.conditions;

  final String memberId;
  final List<String> before;
  final bool _isAllergies;

  @override
  State<ThingsSheet> createState() => _ThingsSheetState();
}

class _ThingsSheetState extends State<ThingsSheet> {
  late final _text = TextEditingController(text: widget.before.join('\n'));

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  /// What was typed, and what somebody else has added since this sheet was opened: an
  /// allergy must not get lost because two people wrote at the same time.
  List<String> _with(List<String> now) => [
    for (final line in _text.text.split('\n'))
      if (line.trim().isNotEmpty) line.trim(),
    for (final thing in now)
      if (!widget.before.contains(thing)) thing,
  ];

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final title = widget._isAllergies
        ? l10n.healthAllergies
        : l10n.healthConditions;
    return CardSheet(
      memberId: widget.memberId,
      title: title,
      message: l10n.healthOnePerLine,
      save: (card) => widget._isAllergies
          ? card.change(allergies: _with(card.allergies))
          : card.change(conditions: _with(card.conditions)),
      children: [
        Padding(
          padding: FbSpace.page.copyWith(top: 8),
          child: FbTextField(
            controller: _text,
            hint: widget._isAllergies
                ? l10n.healthAllergyHint
                : l10n.healthConditionHint,
            spokenLabel: title,
            autofocus: true,
            minLines: 3,
            maxLines: 6,
            keyboardType: TextInputType.multiline,
            inputFormatters: const [_LineLimits()],
          ),
        ),
      ],
    );
  }
}

/// As many lines as the server takes, and as long.
class _LineLimits extends TextInputFormatter {
  const _LineLimits();

  static const _most = 30;
  static const _longest = 120;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final lines = newValue.text.split('\n');
    if (lines.length <= _most &&
        lines.every((line) => line.length <= _longest)) {
      return newValue;
    }
    final text = [
      for (final line in lines.take(_most))
        line.substring(0, math.min(line.length, _longest)),
    ].join('\n');
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(
        offset: math.min(newValue.selection.end, text.length),
      ),
    );
  }
}

/// The person's own sentence to whoever comes to help.
class NoteSheet extends StatefulWidget {
  const NoteSheet(this.memberId, this.card, {super.key});

  final String memberId;
  final HealthCard card;

  @override
  State<NoteSheet> createState() => _NoteSheetState();
}

class _NoteSheetState extends State<NoteSheet> {
  late final _text = TextEditingController(text: widget.card.note);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return CardSheet(
      memberId: widget.memberId,
      title: l10n.healthNote,
      message: l10n.healthNoteWhy,
      save: (card) {
        final note = _text.text.trim();
        return card.change(note: () => note.isEmpty ? null : note);
      },
      children: [
        Padding(
          padding: FbSpace.page.copyWith(top: 8),
          child: FbTextField(
            controller: _text,
            hint: l10n.healthNoteHint,
            spokenLabel: l10n.healthNote,
            autofocus: true,
            minLines: 3,
            maxLines: 6,
            maxLength: 500,
            keyboardType: TextInputType.multiline,
          ),
        ),
      ],
    );
  }
}

/// Whether the medicines of the plan stand on the card. Only the person decides that.
class MedicinesSheet extends StatefulWidget {
  const MedicinesSheet(this.memberId, this.card, {super.key});

  final String memberId;
  final HealthCard card;

  @override
  State<MedicinesSheet> createState() => _MedicinesSheetState();
}

class _MedicinesSheetState extends State<MedicinesSheet> {
  late bool _shows = widget.card.showsMedicines;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return CardSheet(
      memberId: widget.memberId,
      title: l10n.healthMedicines,
      message: l10n.healthMedicinesFrom,
      save: (card) => card.change(showsMedicines: _shows),
      children: [
        FbSwitchRow(
          title: l10n.healthMedicinesShow,
          value: _shows,
          onChanged: (value) => setState(() => _shows = value),
        ),
      ],
    );
  }
}
