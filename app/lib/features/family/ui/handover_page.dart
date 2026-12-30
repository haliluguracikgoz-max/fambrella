import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/ui/ending.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bizimkiler kime devredilsin?" Answers with `true` when the family is in other hands, or
/// gone.
class HandoverPage extends ConsumerStatefulWidget {
  const HandoverPage(this.familyId, {this.isStaying = false, super.key});

  final String familyId;

  /// Opened from the family itself. Otherwise somebody wants to delete their account and
  /// may also delete the family with it.
  final bool isStaying;

  @override
  ConsumerState<HandoverPage> createState() => _HandoverPageState();
}

class _HandoverPageState extends ConsumerState<HandoverPage> with FbSending {
  String? _chosen;

  Future<void> _handOver(Member to) async {
    final isDone = await send(
      () => ref.read(familyCallsProvider).handOver(widget.familyId, to),
    );
    if (!isDone || !mounted) return;
    showFbToast(
      context,
      context.l10n.familyHandedOver(name: context.format.isolate(to.name)),
    );
    whenInFront(context, () => context.pop(true));
  }

  /// It may be another family than the one on screen, so that one comes first.
  void _invite() {
    ref.read(activeFamilyProvider.notifier).choose(widget.familyId);
    unawaited(context.push(Links.inviteSomebody));
  }

  Future<void> _delete(FamilyState family) async {
    if (await deleteFamily(context, ref, family) && mounted) {
      whenInFront(context, () => context.pop(true));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final value = ref.watch(anyFamilyProvider(widget.familyId));
    final family = value.hasError ? null : value.valueOrNull?.value;
    final heirs = family?.heirs ?? const <Member>[];
    final chosen =
        heirs.firstWhereOrNull((member) => member.id == _chosen) ??
        heirs.firstOrNull;
    // Nothing new begins there while Fambrella is off.
    final canInvite = !ref.watch(isClosedProvider);
    return FbPage(
      title: switch (family) {
        null => null,
        _ when heirs.isEmpty => l10n.familyNoHeir,
        _ => l10n.familyHeirTitle(family: context.format.isolate(family.name)),
      },
      subtitle: switch (family) {
        null => null,
        _ when heirs.isEmpty =>
          widget.isStaying
              ? null
              : l10n.familyNoHeirBody(way: canInvite ? 'invite' : 'delete'),
        _ when widget.isStaying => l10n.familyHeirBody,
        _ => l10n.familyHeirAccountBody,
      },
      bottom: family == null
          ? null
          : Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: FbSpace.x1,
              children: [
                if (problem case final problem?) FbProblem(problem),
                if (chosen != null)
                  FbButton(
                    l10n.familyHandOver,
                    busy: isSending,
                    onPressed: () => unawaited(_handOver(chosen)),
                  )
                else if (canInvite)
                  FbButton(l10n.familyInvite, onPressed: _invite),
                if (!widget.isStaying)
                  FbButton.destructive(
                    l10n.familyDeleteToo,
                    expand: true,
                    onPressed: isSending
                        ? null
                        : () => unawaited(_delete(family)),
                  ),
              ],
            ),
      body: FbData(
        value: value,
        onRetry: ref.read(anyFamilyProvider(widget.familyId).notifier).refresh,
        builder: (_, _) => FbGroup.people(
          children: [
            for (final member in heirs)
              FbChoiceRow(
                leading: MemberAvatar(member, showState: false),
                title: member.name,
                subtitle: member.role.text(l10n),
                selected: member.id == chosen?.id,
                onTap: () => setState(() => _chosen = member.id),
              ),
          ],
        ),
      ),
    );
  }
}
