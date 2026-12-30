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
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await ref.read(apiProvider).delete('/me', {'confirm': true});
    } on ApiError catch (e) {
      final isGone = _isUnsure && e.code == ApiErrorCode.unauthorized;
      if (!isGone) return _explain(e);
    }
    if (mounted) showFbToast(context, l10n.settingsDeleted);
    await session.end();
  }

  Future<void> _explain(ApiError e) async {
    if (!mounted) return;
    if (e.code == ApiErrorCode.conflict && e.details['families'] is List) {
      return _handOver(readList(e.details['families'], (json) => json.str('id')));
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
    final hasPlus = ref.watch(familyNowProvider)?.plan == FamilyPlan.plus;
    return FbPage(
      title: l10n.settingsDeleteTitle,
      subtitle: l10n.settingsDeleteBody,
      bottom: ValueListenableBuilder(
        valueListenable: _typed,
        builder: (context, typed, _) => FbButton(
          l10n.settingsDelete,
          busy: _isBusy,
          onPressed: isTheWord(typed.text, l10n.settingsDeleteWord)
              ? _delete
              : null,
        ),
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (hasFamily) ...[
            const SizedBox(height: FbSpace.x2),
            FbPoints([
              (FbIcons.mapPin, l10n.settingsDeleteLocations),
              (FbIcons.chatCircle, l10n.settingsDeleteMessages),
              if (FbBuild.health) (FbIcons.pill, l10n.settingsDeleteHealth),
              (FbIcons.umbrella, l10n.settingsDeleteSos),
            ]),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
              child: Text(
                l10n.settingsDeleteStays,
                style: t.body.tinted(context.colors.inkSoft),
              ),
            ),
          ],
          if (FbBuild.plus && hasPlus)
            FbRow(
              icon: FbIcons.sparkle,
              title: l10n.settingsDeletePlus,
              onTap: () => unawaited(ref.read(shopProvider).manage()),
            ),
          Padding(
            padding: FbSpace.page,
            child: FbTextField(
              controller: _typed,
              label: l10n.settingsDeleteType(word: l10n.settingsDeleteWord),
              error: _problem,
              autofocus: true,
              textCapitalization: TextCapitalization.characters,
              textInputAction: TextInputAction.done,
            ),
          ),
        ],
      ),
    );
  }
}
