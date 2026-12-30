import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What no longer works while the protection is stopped, who is told, and what works all
/// the same. Then the phone asks for its own lock.
Future<void> askToStop(BuildContext context) =>
    showFbSheet<void>(context, builder: (_) => const _StopSheet());

class _StopSheet extends ConsumerStatefulWidget {
  const _StopSheet();

  @override
  ConsumerState<_StopSheet> createState() => _StopSheetState();
}

class _StopSheetState extends ConsumerState<_StopSheet> {
  bool _isBusy = false;
  bool _hasFailed = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final me = ref.watch(familyNowProvider)?.me;
    final settings = me == null
        ? null
        : ref.watch(safetyProvider(me.id)).valueOrNull?.value;
    final isWatched =
        settings?.inactivity.worksOn(ref.watch(dayProvider)) ?? false;
    return FbSheet(
      title: l10n.protectionStopTitle,
      actions: [
        if (_hasFailed) FbProblem(l10n.protectionStopFailed),
        FbButton(
          l10n.protectionStopIt,
          busy: _isBusy,
          onPressed: () => unawaited(_stop()),
        ),
        FbButton.quiet(
          l10n.coreCancel,
          expand: true,
          onPressed: () => Navigator.of(context).pop(),
        ),
      ],
      children: [
        FbPoints([
          (FbIcons.mapPin, l10n.protectionStopPlace),
          (FbIcons.bellSlash, l10n.protectionStopSiren),
          if (isWatched) (FbIcons.usersThree, l10n.protectionStopTold),
          (FbIcons.siren, l10n.protectionStopSos),
        ]),
      ],
    );
  }

  Future<void> _stop() async {
    if (_isBusy) return;
    setState(() {
      _isBusy = true;
      _hasFailed = false;
    });
    try {
      final check = await ref.read(fbAlertProvider).confirmOwner();
      // Somebody else who holds this phone does not get past here.
      if (check != OwnerCheck.cancelled) {
        await ref.read(fbCoreProvider).pause();
        if (mounted) Navigator.of(context).pop();
      }
    } on Exception {
      if (mounted) _hasFailed = true;
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }
}
