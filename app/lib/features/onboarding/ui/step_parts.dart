import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Leads on to whatever is next.
void goOn(BuildContext context) =>
    whenInFront(context, () => context.go(Links.start));

/// To the step before, or to where somebody came from who is inside already.
void stepBack(BuildContext context, StartStep step) =>
    context.canPop() ? context.pop() : context.go(step.path);

/// The back gesture of the phone does the same as the arrow. The pages of the first
/// minutes follow each other without lying on top of each other, so that it works also
/// after the app was closed in between.
class StepBack extends StatelessWidget {
  const StepBack({required this.onBack, required this.child, super.key});

  final VoidCallback onBack;
  final Widget child;

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) onBack();
    },
    child: child,
  );
}

/// "1 / 3" at the end of the bar.
class StepCount extends ConsumerWidget {
  const StepCount(this.step, {super.key});

  final StartStep step;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final steps = countedSteps(
      ref.watch(answeredProvider),
      ref.watch(protectionProvider).valueOrNull ?? const {},
    );
    final at = steps.indexOf(step) + 1;
    if (at == 0 || steps.length < 2) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 12),
      child: Text(
        context.l10n.onboardingCount(n: '$at', all: '${steps.length}'),
        style: context.type.caption.tabular.tinted(context.colors.inkSoft),
      ),
    );
  }
}

/// A yes that says what happens, and below it a quiet no.
class YesAndNo extends StatelessWidget {
  const YesAndNo({
    required this.yes,
    required this.no,
    required this.onYes,
    required this.onNo,
    this.busy = false,
    super.key,
  });

  final String yes;
  final String no;
  final VoidCallback? onYes;
  final VoidCallback? onNo;
  final bool busy;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: FbSpace.x2,
    children: [
      FbButton(yes, busy: busy, onPressed: onYes),
      FbButton.quiet(no, expand: true, onPressed: busy ? null : onNo),
    ],
  );
}

/// What went wrong, in one line below a field or above the buttons.
class StepProblem extends StatelessWidget {
  const StepProblem(this.text, {super.key});

  final String? text;

  @override
  Widget build(BuildContext context) => FbReveal(
    news: text,
    child: text == null
        ? const SizedBox.shrink()
        : Padding(
            padding: FbSpace.page.copyWith(top: FbSpace.item),
            child: Semantics(
              liveRegion: true,
              child: Text(
                text!,
                style: context.type.body.tinted(context.colors.sosText),
              ),
            ),
          ),
  );
}
