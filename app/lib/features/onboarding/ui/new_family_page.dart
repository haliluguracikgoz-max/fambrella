import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// One question: how the family calls itself. The two empty places say what comes next.
class NewFamilyPage extends ConsumerStatefulWidget {
  const NewFamilyPage({super.key});

  @override
  ConsumerState<NewFamilyPage> createState() => _NewFamilyPageState();
}

class _NewFamilyPageState extends ConsumerState<NewFamilyPage> {
  /// The same id for every attempt, so that a slow answer never makes two families.
  final _id = const Uuid().v4();
  final _name = TextEditingController();
  bool _busy = false;
  ApiError? _problem;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  /// Only adults found a family. The same button again would lead nowhere.
  bool get _isRefused => _problem?.code == ApiErrorCode.forbidden;

  Future<void> _create() async {
    final name = _name.text.trim();
    if (name.isEmpty || _busy || _isRefused) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    final session = ref.read(sessionProvider.notifier);
    try {
      await ref.read(apiProvider).post('/families', {'id': _id, 'name': name});
      await session.reload();
      if (!mounted) return;
      ref.read(activeFamilyProvider.notifier).choose(_id);
      whenInFront(context, () => context.go(Links.inviteSomebody));
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _problem = e;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final user = ref.watch(userProvider);
    final me = (user?.displayName ?? '').trim();
    final isFirst = ref.watch(stageProvider) == AppStage.noFamily;
    void back() => stepBack(context, StartStep.family);
    return StepBack(
      onBack: back,
      child: FbUmbrellaPage.high(
        umbrella: FbUmbrella(
          places: [
            const FbUmbrellaPlace.free(id: 'before'),
            FbUmbrellaPlace(
              id: 'me',
              name: me.split(RegExp(r'\s+')).first,
              face: (size) => FbAvatar(
                name: me,
                colorIndex: 0,
                photoUrl: user?.photoUrl,
                size: size,
              ),
            ),
            const FbUmbrellaPlace.free(id: 'after'),
          ],
          lit: 1,
          edge: FbUmbrella.high(context) + 24,
        ),
        onCanopy: FbCanopyBar.back(context, onBack: back),
        bottom: _isRefused
            ? FbButton(
                l10n.onboardingHaveInvite,
                onPressed: () => context.canPop()
                    ? context.pushReplacement(Links.joinFamily)
                    : context.go(Links.joinFamily),
              )
            : ValueListenableBuilder(
                valueListenable: _name,
                builder: (context, typed, _) => FbButton(
                  l10n.onboardingNewDone,
                  busy: _busy,
                  onPressed: typed.text.trim().isEmpty ? null : _create,
                ),
              ),
        children: [
          FbStepTitle(l10n.onboardingNewTitle),
          const SizedBox(height: FbSpace.x4),
          Padding(
            padding: FbSpace.page,
            child: FbTextField(
              controller: _name,
              spokenLabel: l10n.onboardingNewTitle,
              hint: l10n.onboardingNewHint,
              autofocus: true,
              maxLength: 40,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.done,
              onChanged: (_) {
                if (_problem != null) setState(() => _problem = null);
              },
              onSubmitted: (_) => _create(),
            ),
          ),
          _BelowName(
            problem: _problem?.text(l10n),
            // Whoever is in a family already knows how one gets into it.
            hint: isFirst ? l10n.onboardingNewMinor : null,
          ),
        ],
      ),
    );
  }
}

/// One small line: who may found a family, or in its place why it did not work.
class _BelowName extends StatelessWidget {
  const _BelowName({required this.problem, required this.hint});

  final String? problem;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    final words = problem ?? hint;
    if (words == null) return const SizedBox.shrink();
    final c = context.colors;
    return Padding(
      padding: FbSpace.page.copyWith(top: FbSpace.x2),
      child: FbReveal(
        news: problem,
        child: Semantics(
          liveRegion: problem != null,
          child: Text(
            words,
            style: context.type.caption.tinted(
              problem == null ? c.inkSoft : c.sosText,
            ),
          ),
        ),
      ),
    );
  }
}
