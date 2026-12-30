import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Our own words about the position, before Android asks. The words are binding, see
/// `docs/PLAY.md` 5.1: nothing else belongs on this page, and only "Devam et" is a yes.
///
/// First Android's question for the position while the app is used, then on the same page
/// the second step, which leads to Android's page for the position at any time.
class LocationPage extends ConsumerStatefulWidget {
  const LocationPage({required this.onDone, super.key});

  /// Whether the position is allowed at any time, and whether somebody said yes on this
  /// page: Android may still have refused it.
  final void Function(
    BuildContext context, {
    required bool isAllowed,
    required bool isYes,
  })
  onDone;

  @override
  ConsumerState<LocationPage> createState() => _LocationPageState();
}

class _LocationPageState extends ConsumerState<LocationPage> {
  /// What Android calls the choice. Null during the first step.
  String? _choice;
  bool _busy = false;

  FbCore get _core => ref.read(fbCoreProvider);

  Future<bool> _has(Guard guard) async =>
      (await _core.protection())[guard] != GuardState.missing;

  Future<void> _next() async {
    setState(() => _busy = true);
    var isAllowed = false;
    await quietly(() async {
      if (_choice == null) {
        if (!await _has(Guard.location)) await _core.fix(Guard.location);
        if (!await _has(Guard.location)) return;
        isAllowed = await _has(Guard.backgroundLocation);
        if (isAllowed) return;
        _choice = await _core.backgroundLocationLabel();
        // Up to Android 10 it is one more question and no page to find a choice on.
        if (_choice != null) return;
      }
      await _core.fix(Guard.backgroundLocation);
      isAllowed = await _has(Guard.backgroundLocation);
      _choice = null;
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (_choice == null) {
      widget.onDone(context, isAllowed: isAllowed, isYes: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final type = context.type;
    final choice = _choice;
    final no = FbButton.quiet(
      l10n.coreNotNow,
      expand: true,
      onPressed: _busy
          ? null
          : () => widget.onDone(context, isAllowed: false, isYes: false),
    );
    final yes = FbButton(
      choice == null ? l10n.coreContinue : l10n.onboardingLocationOpen,
      busy: _busy,
      onPressed: _next,
    );
    return FbPage.root(
      title: l10n.onboardingLocationTitle,
      bottom: context.textScale > 1.4
          ? Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: FbSpace.x2,
              children: [yes, no],
            )
          : Row(
              spacing: FbSpace.x2,
              children: [
                Expanded(flex: 10, child: no),
                Expanded(flex: 14, child: yes),
              ],
            ),
      body: Padding(
        padding: FbSpace.page.copyWith(top: 4, bottom: FbSpace.item),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l10n.onboardingLocationMain,
              style: type.heading.copyWith(fontWeight: FontWeight.w500),
            ),
            AnimatedSwitcher(
              duration: FbMotion.fast,
              layoutBuilder: (now, before) =>
                  Stack(children: [...before, ?now]),
              child: choice == null
                  ? const _Answers()
                  : FbReveal(
                      news: choice,
                      child: _LastStep(choice: choice),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Who sees it, what happens in an emergency, how long it is kept.
class _Answers extends StatelessWidget {
  const _Answers();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final type = context.type;
    Widget answer(String question, String words) => Text.rich(
      TextSpan(
        children: [
          TextSpan(text: question, style: type.label.tinted(c.ink)),
          TextSpan(text: ' $words'),
        ],
      ),
      style: type.body.tinted(c.inkSoft),
    );
    return Padding(
      padding: const EdgeInsets.only(top: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: [
          answer(l10n.onboardingLocationWho, l10n.onboardingLocationWhoAnswer),
          answer(l10n.onboardingLocationSos, l10n.onboardingLocationSosAnswer),
          answer(
            l10n.onboardingLocationKept,
            l10n.onboardingLocationKeptAnswer,
          ),
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.onboardingLocationStop,
              style: type.caption.tinted(c.inkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

/// The words to look for on Android's page stand out in yellow.
class _LastStep extends StatelessWidget {
  const _LastStep({required this.choice});

  final String choice;

  @override
  Widget build(BuildContext context) {
    final type = context.type;
    final style = type.heading.copyWith(fontWeight: FontWeight.w500);
    final name = context.format.isolate(choice);
    // The place of the name in the sentence, whatever the language.
    final parts = context.l10n.onboardingLocationLast(choice: '\n').split('\n');
    return Padding(
      padding: const EdgeInsets.only(top: 40),
      child: Text.rich(
        semanticsLabel: context.l10n.onboardingLocationLast(choice: '“$name”'),
        TextSpan(
          children: [
            TextSpan(text: parts.first),
            WidgetSpan(
              alignment: PlaceholderAlignment.middle,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: context.colors.sun,
                  borderRadius: FbRadius.fieldAll,
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  // The span grows with the text around it already.
                  child: MediaQuery.withNoTextScaling(
                    child: Text(
                      name,
                      style: type.heading.tinted(context.colors.onSun),
                    ),
                  ),
                ),
              ),
            ),
            TextSpan(text: parts.last),
          ],
        ),
        style: style,
      ),
    );
  }
}

/// The page on its own, for "Koruma durumu" and whoever else needs the position.
class LocationDisclosurePage extends StatelessWidget {
  const LocationDisclosurePage({super.key});

  @override
  Widget build(BuildContext context) => LocationPage(
    onDone: (context, {required isAllowed, required isYes}) {
      if (context.canPop()) {
        context.pop(isAllowed);
      } else {
        goOn(context);
      }
    },
  );
}
