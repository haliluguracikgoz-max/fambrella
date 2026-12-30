import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The six characters of an invitation. Pasting the whole message is enough.
class JoinPage extends ConsumerStatefulWidget {
  const JoinPage({super.key});

  static const path = '${Links.start}/code';

  @override
  ConsumerState<JoinPage> createState() => _JoinPageState();
}

class _JoinPageState extends ConsumerState<JoinPage> {
  final _code = TextEditingController();
  bool _busy = false;
  bool _isGone = false;
  String? _problem;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _look(String code) async {
    setState(() {
      _busy = true;
      _isGone = false;
      _problem = null;
    });
    try {
      final invitation = await ref.refresh(invitationProvider(code).future);
      if (!mounted) return;
      if (invitation != null) {
        ref.read(keptInviteProvider.notifier).keep(code);
        context.go(Links.invite(code));
        return;
      }
      setState(() {
        _busy = false;
        _isGone = true;
      });
      _code.clear();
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
    void back() => context.go(StartStep.family.path);
    final canTryAgain = _problem != null && _code.text.length == 6;
    return StepBack(
      onBack: back,
      child: FbPage(
        onBack: back,
        bottom: canTryAgain
            ? FbButton(l10n.coreRetry, onPressed: () => _look(_code.text))
            : null,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbStepTitle(
              l10n.onboardingCodeTitle,
              subtitle: l10n.onboardingCodeBody,
            ),
            const SizedBox(height: 28),
            Padding(
              padding: FbSpace.page,
              child: FbCodeField(
                controller: _code,
                letters: true,
                isWrong: _isGone,
                enabled: !_busy,
                onChanged: (text) {
                  if (text.isEmpty || !_isGone && _problem == null) return;
                  setState(() {
                    _isGone = false;
                    _problem = null;
                  });
                },
                onCompleted: _look,
              ),
            ),
            Padding(
              padding: FbSpace.page.copyWith(top: 20),
              child: _busy
                  ? const Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: FbSpinner(),
                    )
                  : _isGone || _problem != null
                  ? Semantics(
                      liveRegion: true,
                      child: Text(
                        _problem ?? l10n.onboardingCodeGone,
                        style: context.type.body.tinted(context.colors.sosText),
                      ),
                    )
                  : Text(
                      l10n.onboardingCodeQr,
                      style: context.type.body.tinted(context.colors.inkSoft),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
