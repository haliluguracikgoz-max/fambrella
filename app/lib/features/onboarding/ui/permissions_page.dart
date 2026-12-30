import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks for what the app cannot work without. Nothing is forced: "Koruma durumu" keeps
/// reminding.
class PermissionsPage extends ConsumerWidget {
  const PermissionsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final guards = ref.watch(protectionProvider).valueOrNull ?? const {};
    Widget row(Guard guard, IconData icon, String title) {
      final isMissing = guards[guard] == GuardState.missing;
      return FbRow(
        icon: icon,
        title: title,
        trailing: isMissing
            ? FbButton.outline(
                l10n.onboardingAllow,
                dense: true,
                expand: false,
                onPressed: () => ref.read(fbCoreProvider).fix(guard),
              )
            : Icon(FbIcons.check, color: context.colors.safe),
      );
    }

    return FbPage(
      title: l10n.onboardingSetupTitle,
      subtitle: l10n.onboardingSetupBody,
      bottom: FbButton(
        l10n.coreContinue,
        onPressed: ref.read(setupDoneProvider.notifier).finish,
      ),
      body: Padding(
        padding: const EdgeInsets.only(top: 12),
        child: FbGroup(
          children: [
            row(Guard.location, FbIcons.mapPin, l10n.onboardingLocation),
            row(
              Guard.notifications,
              FbIcons.bell,
              l10n.onboardingNotifications,
            ),
            row(Guard.battery, FbIcons.batteryCharging, l10n.onboardingBattery),
          ],
        ),
      ),
    );
  }
}
