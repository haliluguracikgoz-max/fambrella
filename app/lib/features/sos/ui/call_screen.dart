import 'dart:async';

import 'package:fambrella/features/sos/ui/rest_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// [page] speaks of help from the family. Where nobody would come, the page that calls
/// the emergency number stands in its place.
class IfHelpComes extends ConsumerWidget {
  const IfHelpComes(this.page, {super.key});

  final Widget page;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      ref.watch(canCallForHelpProvider) ? page : const CallScreen();
}

/// The SOS tab where Fambrella is off on this phone and an SOS would reach nobody. What
/// is left is the largest thing on it: the call to the emergency number.
class CallScreen extends ConsumerStatefulWidget {
  const CallScreen({super.key});

  @override
  ConsumerState<CallScreen> createState() => _CallScreenState();
}

class _CallScreenState extends ConsumerState<CallScreen> {
  @override
  void initState() {
    super.initState();
    // Perhaps somebody has just paid on another phone.
    unawaited(ref.read(licenceProvider.notifier).ask());
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    final number = context.format.isolate(
      ref.watch(emergencyNumberProvider).valueOrNull ?? '112',
    );
    void call() => unawaited(ref.read(fbAlertProvider).dialEmergency());
    return RoundStage(
      title: l10n.licenceOffTitle,
      line: l10n.licenceSosClosed(number: number),
      people: const [],
      disc: Semantics(
        button: true,
        label: l10n.sosCallNumber(number: number),
        excludeSemantics: true,
        onTap: call,
        child: FbTap(
          onTap: call,
          shape: const CircleBorder(),
          color: c.sos,
          child: SizedBox.square(
            dimension: FbShelter.size,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              spacing: 8,
              children: [
                Icon(FbIconsFill.phone, size: 44, color: c.onSos),
                SosWord(color: c.onSos, text: number),
              ],
            ),
          ),
        ),
      ),
      buttons: [
        FbButton.quiet(
          l10n.sosSwitchOn,
          expand: true,
          onPressed: () => context.go(Links.licence),
        ),
      ],
    );
  }
}
