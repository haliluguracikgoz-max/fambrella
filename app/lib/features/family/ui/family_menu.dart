import 'dart:async';

import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/ui/actions_sheet.dart';
import 'package:fambrella/features/family/ui/ending.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What is behind the dots of the family: its name, one more family, leaving, and for
/// the founder handing it over or deleting it.
Future<void> showFamilyMenu(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
) {
  final l10n = context.l10n;
  final isOwner = family.me.role == Role.owner;
  final isClosed = ref.read(isClosedProvider);
  return showActions(context, title: family.name, [
    if (family.canManage && !isClosed)
      (
        icon: FbIcons.pencilSimple,
        title: l10n.familyRename,
        isRed: false,
        act: () =>
            showFbSheet<void>(context, builder: (_) => _NameSheet(family.name)),
      ),
    if (isOwner && family.heirs.isNotEmpty)
      (
        icon: FbIcons.crown,
        title: l10n.familyHandOver,
        isRed: false,
        act: () => context.push<bool>(Links.handover(family.id), extra: true),
      ),
    if (!isClosed) ...[
      (
        icon: FbIcons.signIn,
        title: l10n.familyJoinOther,
        isRed: false,
        act: () => context.push(Links.joinFamily),
      ),
      // The server lets only adults found one.
      if (family.me.role != Role.child)
        (
          icon: FbIcons.plus,
          title: l10n.familyNewOne,
          isRed: false,
          act: () => context.push(Links.newFamily),
        ),
    ],
    if (isOwner)
      (
        icon: FbIcons.trash,
        title: l10n.familyDelete,
        isRed: true,
        act: () async {
          if (await deleteFamily(context, ref, family) && context.mounted) {
            whenInFront(context, () => context.go(Links.home));
          }
        },
      )
    else
      (
        icon: FbIcons.signOut,
        title: l10n.familyLeave,
        isRed: true,
        act: () => leaveFamily(context, ref, family),
      ),
  ]);
}

class _NameSheet extends ConsumerStatefulWidget {
  const _NameSheet(this.name);

  final String name;

  @override
  ConsumerState<_NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends ConsumerState<_NameSheet> with FbSending {
  late final _name = TextEditingController(text: widget.name);

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.isEmpty) return;
    if (name == widget.name) return Navigator.of(context).pop();
    final isSaved = await send(
      () => ref.read(familyCallsProvider).rename(name),
    );
    if (isSaved && mounted) closeFbSheet(context);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.familyRenameTitle,
      actions: [
        if (problem case final problem?) FbProblem(problem),
        ValueListenableBuilder(
          valueListenable: _name,
          builder: (_, typed, _) => FbButton(
            l10n.coreSave,
            busy: isSending,
            onPressed: typed.text.trim().isEmpty ? null : _save,
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _name,
            spokenLabel: l10n.familyRenameTitle,
            autofocus: true,
            maxLength: 40,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => unawaited(_save()),
          ),
        ),
      ],
    );
  }
}
