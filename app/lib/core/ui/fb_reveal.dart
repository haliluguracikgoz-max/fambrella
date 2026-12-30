import 'dart:async';

import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/widgets.dart';

/// Scrolls until [child] is in sight whenever there is something new to read in it. In
/// large text an answer would otherwise hide behind the keyboard or a button.
class FbReveal extends StatefulWidget {
  const FbReveal({required this.news, required this.child, super.key});

  /// What there is to read. Null for nothing.
  final Object? news;
  final Widget child;

  @override
  State<FbReveal> createState() => _FbRevealState();
}

class _FbRevealState extends State<FbReveal> {
  @override
  void initState() {
    super.initState();
    if (widget.news != null) _reveal();
  }

  @override
  void didUpdateWidget(FbReveal oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.news != null && widget.news != oldWidget.news) _reveal();
  }

  void _reveal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(
        Scrollable.ensureVisible(
          context,
          duration: FbMotion.fast,
          alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
