import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Alınmazsa Ayşe haber alır". Whoever relies on it has to read when nobody comes.
class HearersRow extends StatelessWidget {
  const HearersRow(this.family, this.person, {super.key});

  final FamilyState family;

  /// Whose medicine it is.
  final Member person;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final hearers = Hearers(family, person);
    final Hearers(:missing, :hasOthers) = hearers;
    final isAlone = !family.active.any((other) => other.id != person.id);
    final names = context.format.names([
      for (final other in missing) other.name,
    ]);
    // Somebody else helps only where there is somebody else.
    final canChoose =
        family.canEdit(person, Editable.safety) &&
        (hasOthers || missing.isEmpty);
    return FbRow(
      icon: missing.isEmpty ? FbIcons.usersThree : null,
      leading: missing.isEmpty
          ? null
          // As far from the words as the icons of the rows above.
          : Padding(
              padding: const EdgeInsetsDirectional.only(end: 4),
              child: Icon(FbIcons.warningCircle, color: context.colors.warn),
            ),
      title: MedsWords.of(context).hearers(hearers),
      subtitle: isAlone
          ? l10n.safetyAlone
          : missing.isEmpty
          ? null
          : canChoose
          ? l10n.safetyFirstOff(n: missing.length, names: names)
          : l10n.safetyAllOff(n: missing.length, names: names),
      onTap: isAlone
          ? family.canManage
                ? () => unawaited(context.push(Links.inviteSomebody))
                : null
          : canChoose
          ? () => unawaited(showCloseContactsSheet(context, person.id))
          : null,
      arrow: missing.isNotEmpty && canChoose,
    );
  }
}
