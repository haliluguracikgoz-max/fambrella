import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A page that only the person who has just opened it may see. In the list of recent apps
/// there is nothing of it, and whoever leaves the app has left the page too.
class Fleeting extends ConsumerStatefulWidget {
  const Fleeting({required this.isAsking, required this.child, super.key});

  /// The phone asks for its lock. That hides the app too, and the page has to stay.
  final bool isAsking;
  final Widget child;

  @override
  ConsumerState<Fleeting> createState() => _FleetingState();
}

class _FleetingState extends ConsumerState<Fleeting> {
  late final FbCore _core = ref.read(fbCoreProvider);
  late final AppLifecycleListener _life;

  @override
  void initState() {
    super.initState();
    unawaited(quietly(() => _core.keepPrivate(true)));
    _life = AppLifecycleListener(
      onHide: () {
        if (!widget.isAsking) fbGoBack(context);
      },
    );
  }

  @override
  void dispose() {
    _life.dispose();
    unawaited(quietly(() => _core.keepPrivate(false)));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
