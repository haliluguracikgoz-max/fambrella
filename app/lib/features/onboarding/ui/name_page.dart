import 'dart:async';

import 'package:fambrella/features/onboarding/data/steps.dart';
import 'package:fambrella/features/onboarding/ui/step_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How the inviter calls this person, once that is known.
final _suggestedName = Provider.autoDispose<String?>((ref) {
  final code = ref.watch(keptInviteProvider);
  if (code == null) return null;
  return ref.watch(invitationProvider(code)).valueOrNull?.memberName;
});

/// "Ailen sana ne diyor?" The panel above is what the family will see, and changes with
/// every letter. The photo is entirely optional.
class NamePage extends ConsumerStatefulWidget {
  const NamePage({super.key});

  @override
  ConsumerState<NamePage> createState() => _NamePageState();
}

class _NamePageState extends ConsumerState<NamePage> {
  late final _name = TextEditingController(
    text: ref.read(userProvider)?.displayName,
  );
  bool _hasTyped = false;
  bool _busy = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    ref.listenManual(
      _suggestedName,
      (_, name) => _prefill(name),
      fireImmediately: true,
    );
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _prefill(String? name) {
    if (name == null || _hasTyped || _name.text.isNotEmpty) return;
    _name.value = TextEditingValue(
      text: name,
      selection: TextSelection.collapsed(offset: name.length),
    );
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      await ref.read(sessionProvider.notifier).updateMe({'displayName': name});
      if (!mounted) return;
      ref.read(answeredProvider.notifier).add(StartStep.name);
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

  /// Before this page there is only the address, and another one is another person.
  Future<void> _otherAddress() async {
    final l10n = context.l10n;
    final email = ref.read(userProvider)?.email ?? '';
    final yes = await confirmFb(
      context,
      title: l10n.onboardingOtherTitle,
      message: l10n.onboardingOtherBody(email: context.format.address(email)),
      action: l10n.coreSignOut,
    );
    if (yes) await ref.read(sessionProvider.notifier).signOut();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final photo = ref.watch(userProvider)?.photoUrl;
    return StepBack(
      onBack: _otherAddress,
      child: ValueListenableBuilder(
        valueListenable: _name,
        builder: (context, typed, field) {
          final name = typed.text.trim();
          return FbUmbrellaPage.high(
            umbrella: FbUmbrella(
              places: [
                null,
                FbUmbrellaPlace(
                  id: 'me',
                  name: name.split(RegExp(r'\s+')).first,
                  face: (size) =>
                      _Face(name: name, photoUrl: photo, size: size),
                ),
                null,
              ],
              lit: 1,
              edge: FbUmbrella.high(context),
              face: 80,
            ),
            onCanopy: FbCanopyBar.back(context, onBack: _otherAddress),
            bottom: FbButton(
              l10n.coreContinue,
              busy: _busy,
              onPressed: name.isEmpty ? null : _save,
            ),
            children: [
              FbStepTitle(l10n.onboardingNameTitle),
              const SizedBox(height: FbSpace.x4),
              field!,
              StepProblem(_problem),
            ],
          );
        },
        child: Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _name,
            spokenLabel: l10n.onboardingNameTitle,
            hint: l10n.onboardingNameHint,
            autofocus: true,
            maxLength: 40,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.givenName],
            onChanged: (_) {
              _hasTyped = true;
              if (_problem != null) setState(() => _problem = null);
            },
            onSubmitted: (_) => _save(),
          ),
        ),
      ),
    );
  }
}

/// One's own face with the camera on its lower edge. Empty before the first letter.
class _Face extends StatelessWidget {
  const _Face({required this.name, required this.photoUrl, required this.size});

  final String name;
  final String? photoUrl;
  final double size;

  static const _badge = 30.0;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    void open() => unawaited(changeMyPhoto(context));
    return Semantics(
      button: true,
      label: photoUrl == null
          ? context.l10n.onboardingPhotoAdd
          : context.l10n.onboardingPhotoChange,
      excludeSemantics: true,
      onTap: open,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: open,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            if (name.isEmpty && photoUrl == null)
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: c.tint(0),
                  ),
                ),
              )
            else
              FbAvatar(
                name: name,
                colorIndex: 0,
                photoUrl: photoUrl,
                size: size,
              ),
            PositionedDirectional(
              end: -8,
              bottom: -10,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.onSun,
                ),
                child: SizedBox.square(
                  dimension: _badge,
                  child: Icon(FbIcons.camera, size: 18, color: c.sun),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
