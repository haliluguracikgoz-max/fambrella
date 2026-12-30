import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/widgets.dart';

/// Asks once more and says what it means for the others. True when the family is gone.
Future<bool> deleteFamily(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
) async {
  final l10n = context.l10n;
  final calls = ref.read(familyCallsProvider);
  final isSure = await confirmFb(
    context,
    title: l10n.familyDeleteTitle(family: family.name),
    message: family.others.isEmpty
        ? l10n.familyDeleteAloneBody
        : l10n.familyDeleteBody,
    action: l10n.familyDelete,
    destructive: true,
  );
  if (!isSure || !context.mounted) return false;
  return sendOrSay(context, () => calls.delete(family.id));
}
