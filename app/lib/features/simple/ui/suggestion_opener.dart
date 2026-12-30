import 'dart:async';

import 'package:fambrella/features/simple/ui/big_leave.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Opens [BigSuggestion] when home has stood open for a moment: after its canopy has
/// opened, and only while nothing else wants an answer. Takes no room itself.
class SuggestionOpener extends ConsumerStatefulWidget {
  const SuggestionOpener({super.key});

  @override
  ConsumerState<SuggestionOpener> createState() => _SuggestionOpenerState();
}

class _SuggestionOpenerState extends ConsumerState<SuggestionOpener> {
  late final Timer _timer;

  /// Somebody asks for me, or I have called for help.
  bool _isNeeded = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 2), (_) => _tryToOpen());
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  void _tryToOpen() {
    final root = Navigator.of(context, rootNavigator: true);
    // Nothing is popped: this only looks at what is in front.
    Route<Object?>? front;
    root.popUntil((route) {
      front = route;
      return true;
    });
    final isHome = GoRouter.of(context).state.uri.path == Links.home;
    if (_isNeeded || !isHome || !(front?.isFirst ?? false)) return;
    if (!FbUndisturbed.isOver) return;
    _timer.cancel();
    unawaited(
      root.push(
        MaterialPageRoute<void>(
          fullscreenDialog: true,
          builder: (_) => const BigSuggestion(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    _isNeeded =
        ref.watch(questionToMeProvider) != null ||
        ref.watch(ownSosProvider).valueOrNull != null;
    return const SizedBox.shrink();
  }
}
