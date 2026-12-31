import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_in_front.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:fambrella/core/ui/fb_undisturbed.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// Around the app: says when only the page in front may show a message.
class FbToasts extends InheritedWidget {
  const FbToasts({required this.isEmergency, required super.child, super.key});

  /// Whether the page in front is one of an emergency. At its lower edge are the buttons
  /// that call for help and end it, and what another page has to say would be taken for
  /// news about the help.
  final ValueGetter<bool> isEmergency;

  static bool _areQuiet(BuildContext context) {
    final around = context.getInheritedWidgetOfExactType<FbToasts>();
    if (FbUndisturbed.isOver && !(around?.isEmergency() ?? false)) return false;
    return ModalRoute.of(context) == null || !context.isInFront;
  }

  @override
  bool updateShouldNotify(FbToasts oldWidget) => false;
}

/// A short message at the bottom that goes away by itself: "Kopyalandı". Not for
/// errors that need a decision. [above] is the height of what stands at the lower edge of
/// the page and is needed right now, for example a field one writes in.
///
/// Above a page of an emergency nothing of another page appears, unless it
/// [isAboutHelp].
void showFbToast(
  BuildContext context,
  String text, {
  IconData? icon,
  String? actionLabel,
  VoidCallback? onAction,
  double above = 0,
  bool isAboutHelp = false,
}) {
  if (!isAboutHelp && FbToasts._areQuiet(context)) return;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: context.colors.action,
        elevation: 0,
        margin: EdgeInsets.fromLTRB(20, 0, 20, 12 + above),
        padding: const EdgeInsets.symmetric(horizontal: 16),
        shape: const RoundedRectangleBorder(borderRadius: FbRadius.buttonAll),
        duration: Duration(seconds: actionLabel == null ? 3 : 6),
        // Flutter would keep every message with a button until somebody touches it. Only
        // with a screen reader one may need that long to get there.
        persist:
            actionLabel != null && MediaQuery.accessibleNavigationOf(context),
        content: _Toast(
          text,
          icon: icon,
          actionLabel: actionLabel,
          onAction: onAction,
        ),
      ),
    );
}

/// The words at the start and the action at the end of one line. When both do not fit
/// beside each other, the action goes below the words, at their start.
class _Toast extends StatefulWidget {
  const _Toast(
    this.text, {
    required this.icon,
    required this.actionLabel,
    required this.onAction,
  });

  final String text;
  final IconData? icon;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  State<_Toast> createState() => _ToastState();
}

class _ToastState extends State<_Toast> {
  /// It takes a moment to go away, in which a second tap would do the same again.
  bool _isDone = false;

  void _act() {
    if (_isDone) return;
    _isDone = true;
    ScaffoldMessenger.of(
      context,
    ).hideCurrentSnackBar(reason: SnackBarClosedReason.action);
    widget.onAction?.call();
  }

  @override
  Widget build(BuildContext context) {
    final color = context.colors.onAction;
    final t = context.type;
    final words = Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (widget.icon != null) ...[
            Icon(widget.icon, size: 20, color: color),
            const SizedBox(width: 10),
          ],
          Flexible(
            child: FbWholeWords(
              child: Text(widget.text, style: t.body.tinted(color)),
            ),
          ),
        ],
      ),
    );
    final label = widget.actionLabel;
    if (label == null) return words;
    return OverflowBar(
      alignment: MainAxisAlignment.spaceBetween,
      spacing: 16,
      children: [
        words,
        Semantics(
          button: true,
          child: FbTap(
            onTap: _act,
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: FbSize.touch,
                minHeight: FbSize.touch,
              ),
              child: Align(
                alignment: AlignmentDirectional.centerEnd,
                widthFactor: 1,
                heightFactor: 1,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(label, style: t.label.tinted(color)),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
