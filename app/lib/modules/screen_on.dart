import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The screen stays on as long as [child] is on it: for a page that somebody watches
/// without touching it, such as a running SOS. A page below another one, or in a tab that
/// is not open, does not count.
class ScreenOn extends ConsumerStatefulWidget {
  const ScreenOn({required this.child, super.key});

  final Widget child;

  @override
  ConsumerState<ScreenOn> createState() => _ScreenOnState();
}

class _ScreenOnState extends ConsumerState<ScreenOn> {
  late final FbCore _core = ref.read(fbCoreProvider);

  bool _isOn = false;

  void _keep({required bool on}) {
    if (on == _isOn) return;
    _isOn = on;
    unawaited(quietly(() => _core.keepScreenOn(on)));
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _keep(on: TickerMode.valuesOf(context).enabled);
  }

  @override
  void dispose() {
    _keep(on: false);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
