import 'package:fambrella/domain/meds/meds.dart';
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
  final _text = TextEditingController();
  late bool _isNewBox = widget.canRefill && widget.stock != null;
  late double? _count = _isNewBox ? _lastBox : widget.stock?.left;
  bool _isWritten = false;

  bool get _isWhole => !(widget.amount.kind?.hasHalves ?? false);

  double? get _lastBox => switch (widget.stock?.box) {
    final box? when box > 0 => box,
    _ => null,
  };

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_isWritten) return;
    _isWritten = true;
    _write();
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _write() {
    final count = _count;
    _text.text = count == null ? '' : context.format.number(count);
  }

  void _close(BoxChange change) => Navigator.of(context).pop(change);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final stock = widget.stock;
    final count = _count;
    // A new box is never empty, the one at hand can be.
    final least = _isNewBox ? 1.0 : 0.0;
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
              _write();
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
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            // The digits open at once, except where the last box is the likely answer.
            key: ValueKey(_isNewBox),
            controller: _text,
            autofocus: !_isNewBox,
            label: _isNewBox ? l10n.medsInNewBox : null,
            spokenLabel: l10n.medsBoxAsk,
            keyboardType: TextInputType.numberWithOptions(decimal: !_isWhole),
            inputFormatters: numberFormatters(isWhole: _isWhole),
            trailing: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Text(
                // Nothing entered yet: 5 takes the general plural in all seven languages.
                widget.amount.withCount(count ?? 5).word(context.format),
                style: context.type.body.tinted(context.colors.inkSoft),
              ),
            ),
            onChanged: (text) => setState(
              () => _count = readNumber(text, min: least, max: 10000),
            ),
          ),
        ),
      ],
    );
  }
}
