import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The screen stays on as long as [child] is open: for a page that somebody watches
/// without touching it, such as a running SOS.
class ScreenOn extends ConsumerStatefulWidget {
  const ScreenOn({required this.child, super.key});

  final Widget child;

  @override
  ConsumerState<ScreenOn> createState() => _ScreenOnState();
}

class _ScreenOnState extends ConsumerState<ScreenOn> {
  late final FbCore _core = ref.read(fbCoreProvider);

  @override
  void initState() {
    super.initState();
    unawaited(quietly(() => _core.keepScreenOn(true)));
  }

  @override
  void dispose() {
    unawaited(quietly(() => _core.keepScreenOn(false)));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
