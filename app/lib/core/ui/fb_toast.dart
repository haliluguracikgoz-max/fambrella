import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// A short message at the bottom that goes away by itself: "Kopyalandı". Not for
/// errors that need a decision. [above] is the height of what stands at the lower edge of
/// the page and is needed right now, for example a field one writes in.
void showFbToast(
  BuildContext context,
  String text, {
  IconData? icon,
  String? actionLabel,
  VoidCallback? onAction,
  double above = 0,
}) {
  final c = context.colors;
  final t = context.type;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.action,
        elevation: 0,
        margin: EdgeInsets.fromLTRB(20, 0, 20, 12 + above),
        padding: EdgeInsetsDirectional.only(
          start: 16,
          end: actionLabel == null ? 16 : 8,
          top: 4,
          bottom: 4,
        ),
        shape: const RoundedRectangleBorder(borderRadius: FbRadius.buttonAll),
        duration: Duration(seconds: actionLabel == null ? 3 : 6),
        // Flutter would keep every message with a button until somebody touches it. Only
        // with a screen reader one may need that long to get there.
        persist:
            actionLabel != null && MediaQuery.accessibleNavigationOf(context),
        action: actionLabel == null
            ? null
            : SnackBarAction(
                label: actionLabel,
                textColor: c.onAction,
                onPressed: onAction ?? () {},
              ),
        content: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 40),
          child: Row(
            children: [
              if (icon != null) ...[
                Icon(icon, size: 20, color: c.onAction),
                const SizedBox(width: 10),
              ],
              Expanded(child: Text(text, style: t.label.tinted(c.onAction))),
            ],
          ),
        ),
      ),
    );
}
