import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whether my phone asks after a crash, and after how hard an impact.
Future<void> chooseCrash(BuildContext context, Member me) =>
    showFbSheet<void>(context, builder: (_) => _CrashSheet(me));

class _CrashSheet extends ConsumerStatefulWidget {
  const _CrashSheet(this.me);

  final Member me;

  @override
  ConsumerState<_CrashSheet> createState() => _CrashSheetState();
}

class _CrashSheetState extends ConsumerState<_CrashSheet> with FbSending {
  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final settings = ref.watch(safetyProvider(widget.me.id)).valueOrNull?.value;
    if (settings == null) return const FbSheet(children: [FbSkeletonRows()]);
    final asks = settings.asksAfterCrash;
    void change({bool? asks, CrashSensitivity? sensitivity}) => unawaited(
      send(
        () => changeSafety(
          ref,
          widget.me.id,
          settings.withCrash(
            asks: asks ?? settings.asksAfterCrash,
            sensitivity: sensitivity ?? settings.crashSensitivity,
          ),
        ),
      ),
    );
    Widget choice(CrashSensitivity to, String title, [String? means]) =>
        FbChoiceRow(
          title: title,
          subtitle: means,
          selected: settings.crashSensitivity == to,
          onTap: isSending ? null : () => change(sensitivity: to),
        );
    return FbSheet(
      title: l10n.safetyCrash,
      message: l10n.safetyCrashHonest,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton.outline(
          l10n.safetyTry,
          onPressed: () {
            final router = GoRouter.of(context);
            Navigator.of(context).pop();
            unawaited(router.push(Links.crashDrill));
          },
        ),
      ],
      children: [
        const SizedBox(height: FbSpace.item),
        FbSwitchRow(
          title: l10n.safetyCrashAsks,
          subtitle: l10n.safetyCrashThen,
          value: asks,
          onChanged: isSending ? null : (on) => change(asks: on),
        ),
        if (asks) ...[
          const SizedBox(height: FbSpace.x4),
          choice(CrashSensitivity.low, l10n.safetyCrashHard),
          choice(CrashSensitivity.normal, l10n.safetyCrashMedium),
          choice(
            CrashSensitivity.high,
            l10n.safetyCrashLight,
            l10n.safetyCrashLightMeans,
          ),
        ],
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 20, 0),
          child: Text(
            l10n.safetyCrashDriving,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }
}
