import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Asks for one thing: a picture, what the person gains, what stops working without it.
/// Every answer leads on, and everything stays usable after a no.
class PermissionPage extends ConsumerStatefulWidget {
  const PermissionPage({
    required this.guard,
    required this.picture,
    required this.title,
    required this.words,
    required this.yes,
    this.step,
    super.key,
  });

  /// Its place in the first minutes. Without one the page lies on top of another one and
  /// answers it with a `bool`.
  final StartStep? step;
  final Guard guard;
  final String picture;
  final FbText title;
  final FbText words;

  /// Says what happens: "Bildirimlere izin ver".
  final FbText yes;

  @override
  ConsumerState<PermissionPage> createState() => _PermissionPageState();
}

class _PermissionPageState extends ConsumerState<PermissionPage> {
  bool _busy = false;

  Future<void> _allow() async {
    setState(() => _busy = true);
    final core = ref.read(fbCoreProvider);
    var isAllowed = false;
    await quietly(() async {
      await core.fix(widget.guard);
      isAllowed = (await core.protection())[widget.guard] == GuardState.ok;
    });
    if (mounted) _answered(isYes: true, isAllowed: isAllowed);
  }

  /// A yes counts as one, even if Android has refused it afterwards.
  void _answered({bool isYes = false, bool isAllowed = false}) {
    if (widget.step case final step?) {
      ref.read(answeredProvider.notifier).add(step, isYes: isYes);
      goOn(context);
    } else if (context.canPop()) {
      whenInFront(context, () => context.pop(isAllowed));
    } else {
      goOn(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final step = widget.step;
    final before = step == null ? null : StartStep.values[step.index - 1];
    void back() => before == null ? _answered() : context.go(before.path);
    return StepBack(
      onBack: back,
      child: FbPage(
        onBack: back,
        actions: [if (step != null) StepCount(step)],
        bottom: YesAndNo(
          yes: widget.yes(l10n),
          no: l10n.coreNotNow,
          busy: _busy,
          onYes: _allow,
          onNo: _answered,
        ),
        body: IntrinsicHeight(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: FbSpace.item),
                  child: Center(
                    child: FbPicture(
                      widget.picture,
                      height: 200 / context.textScale.clamp(1, 1.6),
                    ),
                  ),
                ),
              ),
              FbStepTitle(widget.title(l10n)),
              Padding(
                padding: FbSpace.page.copyWith(top: 8, bottom: FbSpace.item),
                child: Text(
                  widget.words(l10n),
                  style: context.type.body.tinted(context.colors.inkSoft),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
