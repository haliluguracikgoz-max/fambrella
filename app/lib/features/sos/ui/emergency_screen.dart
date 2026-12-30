import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/ui/call_screen.dart';
import 'package:fambrella/features/sos/ui/rest_screen.dart';
import 'package:fambrella/features/sos/ui/running_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The SOS tab. A running SOS stands here in the place of the button. A silent one never
/// does: the tab looks as on any other day.
class EmergencyScreen extends ConsumerWidget {
  const EmergencyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Ended on the lock screen, or by somebody in the family.
    ref.listen(ownLoudSosProvider, (before, now) {
      if (before == null || now != null) return;
      if (ref.read(endedHereProvider) == before.id) return;
      if (GoRouter.of(context).state.uri.path != Links.emergency) return;
      showFbToast(context, context.l10n.sosOver);
    });
    if (ref.watch(ownLoudSosProvider) case final progress?) {
      return RunningPage(progress);
    }
    return const IfHelpComes(RestScreen());
  }
}
