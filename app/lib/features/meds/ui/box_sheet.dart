import 'package:fambrella/features/meds/data/med.dart';
import 'package:fambrella/features/meds/ui/amounts.dart';
import 'package:fambrella/features/meds/ui/count_field.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What the sheet of the box answers.
sealed class BoxChange {
  const BoxChange();
}

/// So many are in it, somebody has counted.
class BoxCounted extends BoxChange {
  const BoxCounted(this.left);
  final double left;
}

/// "Kutu yenilendi": so many were in the new one.
class BoxRefilled extends BoxChange {
  const BoxRefilled(this.added);
  final double added;
}

/// Nobody wants to count any more.
class BoxNotCounted extends BoxChange {
  const BoxNotCounted();
}

/// How many are in the box. With [canRefill] the usual reason to open it is a new box.
Future<BoxChange?> showBoxSheet(
  BuildContext context, {
  required MedStock? stock,
  required Amount amount,
  required bool canRefill,
}) => showFbSheet<BoxChange>(
  context,
  builder: (_) => _BoxSheet(stock, amount: amount, canRefill: canRefill),
);

class _BoxSheet extends StatefulWidget {
  const _BoxSheet(this.stock, {required this.amount, required this.canRefill});

  final MedStock? stock;
  final Amount amount;
  final bool canRefill;

  @override
  State<_BoxSheet> createState() => _BoxSheetState();
}

class _BoxSheetState extends State<_BoxSheet> {
  late bool _isNewBox = widget.canRefill && widget.stock != null;
  late double? _count = _isNewBox ? _lastBox : widget.stock?.left;

  double? get _lastBox => switch (widget.stock?.box) {
    final box? when box > 0 => box,
    _ => null,
  };

  void _close(BoxChange change) => Navigator.of(context).pop(change);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final stock = widget.stock;
    final count = _count;
    return FbSheet(
      title: _isNewBox
          ? l10n.medsInBox(
              amount: widget.amount.withCount(stock!.left).text(context.format),
            )
          : l10n.medsBoxAsk,
      message: _isNewBox ? null : l10n.medsBoxHint,
      actions: [
        if (_isNewBox) ...[
          FbButton(
            l10n.medsNewBox,
            onPressed: count == null ? null : () => _close(BoxRefilled(count)),
          ),
          FbButton.quiet(
            l10n.medsCorrectCount,
            expand: true,
            onPressed: () => setState(() {
              _isNewBox = false;
              _count = stock!.left;
            }),
          ),
        ] else ...[
          FbButton(
            l10n.coreDone,
            onPressed: count == null ? null : () => _close(BoxCounted(count)),
          ),
          if (stock != null)
            FbButton.quiet(
              l10n.medsStopCounting,
              expand: true,
              onPressed: () => _close(const BoxNotCounted()),
            ),
        ],
      ],
      children: [
        if (_isNewBox)
          Padding(
            padding: FbSpace.page.copyWith(bottom: 6),
            child: Text(
              l10n.medsInNewBox,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
        CountField(
          key: ValueKey(_isNewBox),
          label: _isNewBox ? l10n.medsInNewBox : l10n.medsBoxAsk,
          value: count,
          min: _isNewBox ? 1 : 0,
          max: 10000,
          isWhole: !(widget.amount.kind?.hasHalves ?? false),
          autofocus: stock == null,
          onChanged: (value) => setState(() => _count = value),
        ),
      ],
    );
  }
}
