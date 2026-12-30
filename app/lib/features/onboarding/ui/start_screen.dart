import 'package:fambrella/features/onboarding/ui/create_family_page.dart';
import 'package:fambrella/features/onboarding/ui/permissions_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Shows the step that is missing.
class StartScreen extends ConsumerWidget {
  const StartScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      switch (ref.watch(stageProvider)) {
        AppStage.noFamily => const CreateFamilyPage(),
        _ => const PermissionsPage(),
      };
}
