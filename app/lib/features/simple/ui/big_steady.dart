import 'dart:async';

import 'package:flutter/material.dart';

/// Takes no touch for a moment after it has appeared, and after [about] has changed. A
/// trembling finger taps twice, and the second tap must not answer what has just come
/// under it.
class BigSteady extends StatefulWidget {
  const BigSteady({required this.child, this.about, super.key})
    : waitsAtFirst = true;

  /// Only after [about] has changed.
  const BigSteady.after(this.about, {required this.child, super.key})
    : waitsAtFirst = false;

  final Object? about;
  final bool waitsAtFirst;
  final Widget child;

  @override
  State<BigSteady> createState() => _BigSteadyState();
}

class _BigSteadyState extends State<BigSteady> {
  static const _moment = Duration(milliseconds: 600);
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    if (widget.waitsAtFirst) _wait();
  }

  @override
  void didUpdateWidget(BigSteady old) {
    super.didUpdateWidget(old);
    if (old.about != widget.about) _wait();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _wait() {
    _timer?.cancel();
    _timer = Timer(_moment, () => setState(() => _timer = null));
  }

  @override
  Widget build(BuildContext context) =>
      AbsorbPointer(absorbing: _timer != null, child: widget.child);
}
