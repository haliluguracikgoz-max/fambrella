import 'dart:async';

import 'package:fambrella/features/settings/data/typed_word.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What goes with the account, what stays, and one word against a slip of the finger.
class DeletePage extends ConsumerStatefulWidget {
  const DeletePage({super.key});

  @override
  ConsumerState<DeletePage> createState() => _DeletePageState();
}

class _DeletePageState extends ConsumerState<DeletePage> {
  final _typed = TextEditingController();
  bool _isBusy = false;

  /// An earlier try got no answer. It may have worked all the same.
  bool _isUnsure = false;
  String? _problem;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    final l10n = context.l10n;
    final session = ref.read(sessionProvider.notifier);
    // This page may be gone when the answer is there.
    final app = Navigator.of(context, rootNavigator: true).context;
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await session.leave(() async {
        try {
          await ref.read(apiProvider).delete('/me', {'confirm': true});
        } on ApiError catch (e) {
          final isGone = _isUnsure && e.code == ApiErrorCode.unauthorized;
          if (!isGone) rethrow;
        }
        return true;
      });
    } on ApiError catch (e) {
      return _explain(e);
    }
    if (app.mounted) showFbToast(app, l10n.settingsDeleted);
  }

  Future<void> _explain(ApiError e) async {
    if (!mounted) return;
    if (e.code == ApiErrorCode.conflict) {
      final families = e.details.list('families', (family) => family.str('id'));
      if (families.isNotEmpty) return _handOver(families);
    }
    setState(() {
      _isBusy = false;
      _isUnsure |= e.isOffline;
      _problem = e.isOffline
          ? context.l10n.settingsDeleteUnsure
          : e.text(context.l10n);
    });
  }

  /// Others still need a family that belongs to the person. One page for each.
  Future<void> _handOver(List<String> families) async {
    for (final id in families) {
      if (!context.isInFront) return setState(() => _isBusy = false);
      final isDone = await context.push<bool>(Links.handover(id)) ?? false;
      if (!mounted) return;
      if (!isDone) return setState(() => _isBusy = false);
    }
    await _delete();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final hasFamily = ref.watch(activeFamilyProvider) != null;
    // Only the person can end what they pay. It goes on without the account.
    final paysOn = ref.watch(licenceProvider)?.renews ?? false;
    final runsTimer = ref.watch(myTimersProvider).isNotEmpty;
    final typeWord = l10n.settingsDeleteType(word: l10n.settingsDeleteWord);
    return FbPage(
      title: l10n.settingsDeleteTitle,
      subtitle: l10n.settingsDeleteBody,
      bottom: ValueListenableBuilder(
        valueListenable: _typed,
        builder: (context, typed, _) =>
            isTheWord(typed.text, l10n.settingsDeleteWord)
            ? FbButton.destructive(
                l10n.settingsDelete,
                outlined: true,
                expand: true,
                busy: _isBusy,
                onPressed: _delete,
              )
            : FbButton(l10n.settingsDelete, onPressed: null),
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (hasFamily || paysOn || runsTimer) ...[
            const SizedBox(height: FbSpace.x2),
            FbPoints(
              [
                if (hasFamily) ...[
                  (FbIcons.mapPin, l10n.settingsDeleteLocations),
                  (FbIcons.chatCircle, l10n.settingsDeleteMessages),
                  if (FbBuild.health) (FbIcons.pill, l10n.settingsDeleteHealth),
                  (FbIcons.siren, l10n.settingsDeleteSos),
                ],
                if (runsTimer) (FbIcons.timer, l10n.timersEndsPoint),
                if (paysOn)
                  (FbIcons.creditCard, l10n.settingsDeleteSubscription),
              ],
              links: {
                'cancel': () => unawaited(manageSubscription(context, ref)),
              },
            ),
          ],
          if (hasFamily)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
              child: Text(
                l10n.settingsDeleteStays,
                style: t.body.tinted(context.colors.inkSoft),
              ),
            )
          else if (paysOn || runsTimer)
            const SizedBox(height: 32),
          Padding(
            padding: FbSpace.page.copyWith(bottom: FbSpace.x2),
            child: ExcludeSemantics(child: Text(typeWord, style: t.body)),
          ),
          // The keyboard stays down until somebody touches the field. It would cover what
          // there is to read above.
          Padding(
            padding: FbSpace.page,
            child: FbReveal(
              news: _problem,
              child: FbTextField(
                controller: _typed,
                spokenLabel: typeWord,
                error: _problem,
                textCapitalization: TextCapitalization.characters,
                textInputAction: TextInputAction.done,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
