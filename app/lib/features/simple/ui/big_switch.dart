import 'dart:async';

import 'package:fambrella/features/simple/data/big_mode.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Büyük butonlu mod" among the settings of a person. An admin can switch it on from
/// their own phone; on the other one an introduction says what has happened.
class BigButtonsSwitch extends ConsumerStatefulWidget {
  const BigButtonsSwitch(this.member, {super.key});

  final Member member;

  @override
  ConsumerState<BigButtonsSwitch> createState() => _BigButtonsSwitchState();
}

class _BigButtonsSwitchState extends ConsumerState<BigButtonsSwitch> {
  /// What was asked for, until the server has answered.
  bool? _next;

  Future<void> _change({required bool isOn}) async {
    setState(() => _next = isOn);
    try {
      await setBigButtons(ref, widget.member, isOn: isOn);
    } on ApiError catch (e) {
      if (mounted) showFbToast(context, e.text(context.l10n));
    }
    if (mounted) setState(() => _next = null);
  }

  @override
  Widget build(BuildContext context) => FbSwitchRow(
    icon: FbIcons.squaresFour,
    title: context.l10n.simpleMenu,
    subtitle: context.l10n.simpleMenuLine,
    value: _next ?? widget.member.simpleMode,
    onChanged: _next == null
        ? (isOn) => unawaited(_change(isOn: isOn))
        : null,
  );
}
