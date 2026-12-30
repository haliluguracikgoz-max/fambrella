import 'package:fambrella/features/meds/ui/amounts.dart';
import 'package:fambrella/features/meds/ui/count_field.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How much at one time, and whether before or after eating. Null when the sheet was
/// closed.
Future<(Amount, String?)?> showAmountSheet(
  BuildContext context, {
  required Amount amount,
  required String? note,
}) => showFbSheet<(Amount, String?)>(
  context,
  builder: (_) => _AmountSheet(amount, note),
);

class _AmountSheet extends StatefulWidget {
  const _AmountSheet(this.amount, this.note);

  final Amount amount;
  final String? note;

  @override
  State<_AmountSheet> createState() => _AmountSheetState();
}

class _AmountSheetState extends State<_AmountSheet> {
  late double? _n = widget.amount.n;

  /// Null: something else, which is typed.
  late AmountKind? _kind = widget.amount.kind;
  late final _unit = TextEditingController(text: widget.amount.unit);
  late String? _note = widget.note;

  @override
  void dispose() {
    _unit.dispose();
    super.dispose();
  }

  Amount? get _amount {
    final n = _n;
    if (n == null) return null;
    final kind = _kind;
    if (kind != null) return Amount(n, kind);
    final unit = _unit.text.trim();
    return unit.isEmpty ? null : Amount.other(n, unit);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final amount = _amount;
    final notes = {
      l10n.medsBeforeFood,
      l10n.medsAfterFood,
      // Written by somebody in another language or by hand.
      ?widget.note,
    };
    return FbSheet(
      title: l10n.medsHowMuch,
      actions: [
        FbButton(
          l10n.coreDone,
          onPressed: amount == null
              ? null
              : () => Navigator.of(context).pop((amount, _note)),
        ),
      ],
      children: [
        CountField(
          label: l10n.medsAmount,
          value: _n,
          step: _kind?.hasHalves ?? false ? 0.5 : 1,
          min: _kind?.hasHalves ?? false ? 0.25 : 0.1,
          max: 1000,
          isWhole: false,
          onChanged: (n) => setState(() => _n = n),
        ),
        const SizedBox(height: 12),
        Padding(
          padding: FbSpace.page,
          child: FbChips(
            children: [
              for (final kind in AmountKind.values)
                FbChip(
                  label: kind.word(format, _n ?? 1),
                  selected: kind == _kind,
                  onTap: () => setState(() => _kind = kind),
                ),
              FbChip(
                label: l10n.medsOtherKind,
                selected: _kind == null,
                onTap: () => setState(() => _kind = null),
              ),
            ],
          ),
        ),
        if (_kind == null)
          Padding(
            padding: FbSpace.page.copyWith(top: 8),
            child: FbTextField(
              controller: _unit,
              hint: l10n.medsOtherKindHint,
              spokenLabel: l10n.medsOtherKind,
              autofocus: _unit.text.isEmpty,
              maxLength: 40,
              textCapitalization: TextCapitalization.none,
              onChanged: (_) => setState(() {}),
            ),
          ),
        const SizedBox(height: 20),
        Padding(
          padding: FbSpace.page,
          child: FbChips(
            children: [
              for (final note in notes)
                FbChip(
                  label: format.sentence(note),
                  selected: note == _note,
                  // Tapped again it is neither.
                  onTap: () =>
                      setState(() => _note = note == _note ? null : note),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
