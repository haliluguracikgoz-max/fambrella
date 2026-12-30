import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

class CreateFamilyPage extends ConsumerStatefulWidget {
  const CreateFamilyPage({super.key});

  @override
  ConsumerState<CreateFamilyPage> createState() => _CreateFamilyPageState();
}

class _CreateFamilyPageState extends ConsumerState<CreateFamilyPage> {
  /// The same id for every attempt, so that a slow answer never makes two families.
  final _id = const Uuid().v4();
  late final _name = TextEditingController(
    text: ref.read(userProvider)?.displayName,
  );
  final _family = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _family.dispose();
    super.dispose();
  }

  bool get _isComplete =>
      _name.text.trim().isNotEmpty && _family.text.trim().isNotEmpty;

  Future<void> _create() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final api = ref.read(apiProvider);
    final session = ref.read(sessionProvider.notifier);
    try {
      await api.patch('/me', {'displayName': _name.text.trim()});
      await api.post('/families', {'id': _id, 'name': _family.text.trim()});
      await session.reload();
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.text(context.l10n));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbPage(
      title: l10n.onboardingTitle,
      subtitle: l10n.onboardingBody,
      actions: [
        FbIconButton(
          FbIcons.gearSix,
          label: l10n.settingsTitle,
          onPressed: () => context.push(Links.settings),
        ),
      ],
      bottom: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbButton(
            l10n.onboardingCreate,
            busy: _busy,
            onPressed: _isComplete ? _create : null,
          ),
          FbButton.quiet(
            l10n.onboardingJoin,
            onPressed: _busy ? null : () => _askForCode(context),
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: Column(
          spacing: FbSpace.x4,
          children: [
            FbTextField(
              controller: _name,
              label: l10n.onboardingYourName,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.name],
              onChanged: (_) => setState(() {}),
            ),
            FbTextField(
              controller: _family,
              label: l10n.onboardingFamilyName,
              hint: l10n.onboardingFamilyNameHint,
              error: _error,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.done,
              onChanged: (_) => setState(() => _error = null),
            ),
          ],
        ),
      ),
    );
  }

  void _askForCode(BuildContext context) {
    final l10n = context.l10n;
    final router = GoRouter.of(context);
    unawaited(
      showFbSheet<void>(
        context,
        builder: (context) => FbSheet(
          title: l10n.onboardingJoinTitle,
          message: l10n.onboardingJoinBody,
          children: [
            Padding(
              padding: FbSpace.page,
              child: FbCodeField(
                letters: true,
                autofocus: true,
                onCompleted: (code) {
                  Navigator.of(context).pop();
                  router.push(Links.invite(code));
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
