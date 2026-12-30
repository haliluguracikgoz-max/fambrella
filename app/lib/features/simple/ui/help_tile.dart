import 'dart:async';

import 'package:fambrella/features/simple/ui/big_ask.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Yardım iste" has to be held, like SOS everywhere. Whoever only taps it, or cannot
/// hold, is asked with two large buttons.
class HelpTile extends ConsumerWidget {
  const HelpTile({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final c = context.colors;
    // A silent one is mentioned nowhere on this phone.
    final own = ref.watch(ownSosProvider).valueOrNull;
    if (own != null && own.kind != SosKind.silent) {
      return BigTile(
        icon: FbIcons.siren,
        label: l10n.simpleHelpRunning,
        tone: BigTone.emergency,
        onTap: () => unawaited(context.push(Links.sos(own.id))),
      );
    }

    Future<void> ask() async {
      final isMeant = await askForHelp(context);
      if (isMeant && context.mounted) await startSos(context, ref);
    }

    return Semantics(
      container: true,
      button: true,
      label: l10n.simpleHelp,
      onTap: () => unawaited(ask()),
      excludeSemantics: true,
      child: FbHold(
        label: l10n.simpleHelp,
        isEmergency: true,
        onHeld: () => unawaited(startSos(context, ref)),
        onTap: () => unawaited(ask()),
        tapLabel: l10n.simpleHelp,
        onReleasedEarly: () => unawaited(ask()),
        builder: (context, progress, {required isDown}) => ClipRRect(
          borderRadius: FbRadius.cardAll,
          child: ColoredBox(
            color: c.sos,
            child: Stack(
              fit: StackFit.passthrough,
              children: [
                Positioned.fill(
                  child: AnimatedBuilder(
                    animation: progress,
                    builder: (context, _) => FractionallySizedBox(
                      alignment: AlignmentDirectional.centerStart,
                      widthFactor: progress.value,
                      child: ColoredBox(color: c.onSos.withValues(alpha: 0.2)),
                    ),
                  ),
                ),
                BigTileWords(
                  icon: FbIcons.siren,
                  label: l10n.simpleHelp,
                  line: isDown ? l10n.coreHoldMore : l10n.coreHold,
                  color: c.onSos,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
