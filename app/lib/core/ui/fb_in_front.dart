import 'package:fambrella/core/ui/fb_undisturbed.dart';
import 'package:flutter/widgets.dart';

/// Does [act] when what it closes, replaces or covers is the page of [context] and
/// nothing else: now, or once the page is in front again. Everything that waited goes
/// through here, for example for the server. Meanwhile somebody may have called for help,
/// and the page of that lies above now, or their finger still holds the button.
///
/// ```dart
/// await api.patch(path, changes);
/// if (mounted) whenInFront(context, () => context.pop(true));
/// ```
///
/// When the page is gone by then, nothing happens. A sheet has `closeFbSheet` and a page
/// that only goes back `fbGoBack`.
void whenInFront(BuildContext context, VoidCallback act) {
  if (!context.mounted) return;
  if (context.isInFront && FbUndisturbed.isOver) return act();
  // Whatever changes that also draws a frame, so there is nothing to look for in between.
  WidgetsBinding.instance.addPostFrameCallback(
    (_) => whenInFront(context, act),
  );
}

extension FbInFront on BuildContext {
  /// Whether the page or the sheet around this is the one somebody looks at: nothing has
  /// opened above it, and it is in the tab that is open.
  bool get isInFront {
    var page = ModalRoute.of(this);
    while (page != null) {
      if (!page.isCurrent) return false;
      // The pages of a tab have a navigator of their own, below that of the app.
      final around = page.navigator?.context;
      if (around == null) return false;
      final tab = around.findAncestorWidgetOfExactType<Offstage>();
      if (tab?.offstage ?? false) return false;
      page = ModalRoute.of(around);
    }
    return true;
  }
}
