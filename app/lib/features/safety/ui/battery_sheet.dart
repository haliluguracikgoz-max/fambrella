import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// At how many percent whoever hears first of [member] is told.
Future<void> chooseBattery(BuildContext context, Member member) =>
    showFbSheet<void>(context, builder: (_) => _BatterySheet(member));

class _BatterySheet extends ConsumerStatefulWidget {
  const _BatterySheet(this.member);

  final Member member;

  @override
  ConsumerState<_BatterySheet> createState() => _BatterySheetState();
}

class _BatterySheetState extends ConsumerState<_BatterySheet> with FbSending {
  static const _choices = [10, 15, 20, 30];

  /// Null until somebody has touched anything here.
  int? _chosen;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final member = widget.member;
    final isMine = ref.watch(meProvider)?.id == member.id;
    final settings = ref.watch(safetyProvider(member.id)).valueOrNull?.value;
    if (settings == null) return const FbSheet(children: [FbSkeletonRows()]);
    final percent = _chosen ?? settings.batteryPercent;
    final levels = {..._choices, settings.batteryPercent}.toList()..sort();
    return FbSheet(
      title: isMine ? l10n.safetyMyLevel : l10n.safetyLevel,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton(
          l10n.coreSave,
          busy: isSending,
          onPressed: () => unawaited(_save(settings.withBattery(percent))),
        ),
      ],
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 20, 20, 12),
          child: FbSegments<int>(
            options: {for (final n in levels) n: context.format.percent(n)},
            value: percent,
            onChanged: isSending ? null : (n) => setState(() => _chosen = n),
          ),
        ),
        Padding(
          padding: FbSpace.page,
          child: Text(
            l10n.safetyLevelOnce,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }

  Future<void> _save(SafetySettings next) async {
    final isSaved = await send(() => changeSafety(ref, widget.member.id, next));
    if (isSaved && mounted) Navigator.of(context).pop();
  }
}
