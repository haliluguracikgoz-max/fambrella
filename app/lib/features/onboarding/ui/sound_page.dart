import 'package:fambrella/features/onboarding/data/siren_choice.dart';
import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Before the first siren can come, the person knows that it rings on a silent phone and
/// decides who may sound one. A decision and no gain, so there is no picture.
class SoundPage extends ConsumerStatefulWidget {
  const SoundPage({super.key});

  @override
  ConsumerState<SoundPage> createState() => _SoundPageState();
}

class _SoundPageState extends ConsumerState<SoundPage> {
  SirenAllowed? _chosen;
  bool _busy = false;
  String? _problem;

  /// Both answers keep the choice. Only the yes also asks Android for the full volume.
  Future<void> _answer({required bool isLoud}) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      if (_chosen case final chosen?) await allowSiren(ref, chosen);
      if (isLoud) {
        await quietly(() => ref.read(fbCoreProvider).fix(Guard.silentOverride));
      }
      if (!mounted) return;
      ref.read(answeredProvider.notifier).add(StartStep.sound);
      goOn(context);
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _problem = e.text(context.l10n);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final safety = ref.watch(mySafetyProvider).valueOrNull;
    final allowed =
        _chosen ??
        (safety == null ? SirenAllowed.family : sirenAllowedIn(safety));
    void back() => context.go(StartStep.battery.path);
    Widget choice(SirenAllowed value, String title, [String? subtitle]) =>
        FbChoiceRow(
          title: title,
          subtitle: subtitle,
          selected: value == allowed,
          onTap: _busy ? null : () => setState(() => _chosen = value),
        );
    return StepBack(
      onBack: back,
      child: FbPage(
        onBack: back,
        actions: const [StepCount(StartStep.sound)],
        bottom: YesAndNo(
          yes: l10n.onboardingSoundYes,
          no: l10n.coreNotNow,
          busy: _busy,
          onYes: () => _answer(isLoud: true),
          onNo: () => _answer(isLoud: false),
        ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbStepTitle(l10n.onboardingSoundTitle),
            Padding(
              padding: FbSpace.page.copyWith(top: 8, bottom: 20),
              child: Text(
                l10n.onboardingSoundBody,
                style: context.type.body.tinted(context.colors.inkSoft),
              ),
            ),
            choice(SirenAllowed.family, l10n.onboardingSirenFamily),
            choice(SirenAllowed.close, l10n.onboardingSirenClose),
            choice(
              SirenAllowed.nobody,
              l10n.onboardingSirenNobody,
              l10n.onboardingSirenNobodyMeans,
            ),
            StepProblem(_problem),
          ],
        ),
      ),
    );
  }
}
