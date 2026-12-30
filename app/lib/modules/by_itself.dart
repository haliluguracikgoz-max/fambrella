import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/modules/stage.dart';
import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

/// Opens what nobody has tapped on: a question, a suggestion, a link that had to wait. It
/// never comes between somebody and their own help: not under a finger that holds the
/// button, and not above a page of an emergency. When both are over, it opens.
///
/// Gives back how to call it off.
VoidCallback openByItself(GoRouter router, VoidCallback open) {
  final pages = router.routerDelegate;
  var isOver = false;
  var isLooking = false;
  late final VoidCallback look;

  void stop() {
    if (isOver) return;
    isOver = true;
    FbUndisturbed.changes.removeListener(look);
    pages.removeListener(look);
  }

  // With the next frame: what ends is often followed at once by a page of its own.
  look = () {
    if (isLooking) return;
    isLooking = true;
    WidgetsBinding.instance
      ..addPostFrameCallback((_) {
        isLooking = false;
        if (isOver || !FbUndisturbed.isOver) return;
        final configuration = pages.currentConfiguration;
        if (configuration.isEmpty) return;
        if (isEmergencyPage(router.state.uri.path)) return;
        stop();
        open();
      })
      ..ensureVisualUpdate();
  };
  FbUndisturbed.changes.addListener(look);
  pages.addListener(look);
  look();
  return stop;
}
