import 'dart:async';

import 'package:fambrella/features/sos/ui/fleeting.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Shows [child] only to whoever can open the lock of this phone, as long as it stays in
/// their hand.
class BehindLock extends ConsumerStatefulWidget {
  const BehindLock({required this.child, super.key});

  final Widget child;

  @override
  ConsumerState<BehindLock> createState() => _BehindLockState();
}

class _BehindLockState extends ConsumerState<BehindLock> {
  late final AppLifecycleListener _life;
  bool _isOpen = false;

  /// Something lies over the app: the lock itself, or the list of recent apps.
  bool _isCovered = false;

  @override
  void initState() {
    super.initState();
    _life = AppLifecycleListener(
      onInactive: () => setState(() => _isCovered = true),
      onResume: () => setState(() => _isCovered = false),
    );
    unawaited(_ask());
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    var answer = OwnerCheck.cancelled;
    try {
      answer = await ref.read(fbAlertProvider).confirmOwner();
    } on Exception {
      // Without an answer it stays closed.
    }
    if (!mounted) return;
    if (answer == OwnerCheck.cancelled) return fbGoBack(context);
    setState(() => _isOpen = true);
  }

  @override
  Widget build(BuildContext context) => Fleeting(
    isAsking: !_isOpen,
    child: _isOpen && !_isCovered
        ? widget.child
        : ColoredBox(
            color: context.colors.ground,
            child: const SizedBox.expand(),
          ),
  );
}
