import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who may sound a siren on my phone. Applies at once and closes.
Future<void> chooseSiren(BuildContext context, Member me) =>
    showFbSheet<void>(context, builder: (_) => _SirenSheet(me));

class _SirenSheet extends ConsumerStatefulWidget {
  const _SirenSheet(this.me);

  final Member me;

  @override
  ConsumerState<_SirenSheet> createState() => _SirenSheetState();
}

class _SirenSheetState extends ConsumerState<_SirenSheet> with FbSending {
  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final settings = ref.watch(safetyProvider(widget.me.id)).valueOrNull?.value;
    if (settings == null) return const FbSheet(children: [FbSkeletonRows()]);
    return FbSheet(
      title: l10n.safetySirenWho,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton.outline(
          l10n.safetyTrySiren,
          onPressed: () =>
              unawaited(quietly(ref.read(fbAlertProvider).testSiren)),
        ),
      ],
      children: [
        const SizedBox(height: FbSpace.item),
        SirenAllowChoice(
          value: sirenAllowedIn(settings.json),
          onChanged: isSending
              ? null
              : (allowed) => unawaited(_save(settings, allowed)),
        ),
      ],
    );
  }

  Future<void> _save(SafetySettings settings, SirenAllowed allowed) async {
    final isSaved = await send(
      () => changeSafety(ref, widget.me.id, settings.withSiren(allowed.wire)),
    );
    if (isSaved && mounted) Navigator.of(context).pop();
  }
}
