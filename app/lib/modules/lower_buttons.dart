import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/material.dart';

/// What stands at the lower edge of a page, one button below the other.
class LowerButtons extends StatelessWidget {
  const LowerButtons({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    spacing: FbSpace.item,
    children: children,
  );

  /// The height of all of them, for one of them.
  static double heightAround(BuildContext button) {
    var height = 0.0;
    button.visitAncestorElements((element) {
      if (element.widget is! LowerButtons) return true;
      height = element.size?.height ?? 0;
      return false;
    });
    return height;
  }
}

/// One of the [LowerButtons], for what happens on the server now or visibly not. What went
/// wrong is said above them, because this one has to be pressed again.
class ChangeButton extends StatefulWidget {
  const ChangeButton(
    this.label, {
    required this.action,
    this.after,
    this.isQuiet = false,
    super.key,
  });

  final String label;
  final Future<void> Function() action;
  final void Function(BuildContext context)? after;
  final bool isQuiet;

  @override
  State<ChangeButton> createState() => _ChangeButtonState();
}

class _ChangeButtonState extends State<ChangeButton> {
  bool _isBusy = false;

  Future<void> _run() async {
    setState(() => _isBusy = true);
    try {
      await widget.action();
      if (mounted) widget.after?.call(context);
    } on ApiError catch (error) {
      if (!mounted) return;
      showFbToast(
        context,
        error.text(context.l10n),
        above: FbSpace.item + LowerButtons.heightAround(context),
      );
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) => widget.isQuiet
      ? FbButton.quiet(
          widget.label,
          expand: true,
          busy: _isBusy,
          onPressed: _run,
        )
      : FbButton.outline(widget.label, busy: _isBusy, onPressed: _run);
}
