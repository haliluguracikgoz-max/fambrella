import 'dart:async';

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Who hears first of an alarm of [member], and in words which close contact does not:
/// Fambrella is off on their phones. If nobody hears it first, also who is told instead.
/// That nobody is told at all belongs to the trouble.
({List<Member> hearing, String? trouble, String? instead}) closeContactsNow(
  BuildContext context,
  FamilyState family,
  Member member,
) {
  final first = family.alarmContactsOf(member);
  final silent = [
    for (final person in family.closeContactsOf(member))
      if (person.hearsNothing) person.name,
  ];
  final instead = _toldInstead(context.l10n, family, member, first);
  return (
    hearing: [
      for (final person in first)
        if (!person.hearsNothing) person,
    ],
    trouble: silent.isEmpty
        ? null
        : [
            context.l10n.closeOff(
              n: silent.length,
              names: context.format.names(silent),
            ),
            if (instead case (:final words, isGood: false)) words,
          ].join('\n'),
    instead: instead != null && instead.isGood ? instead.words : null,
  );
}

/// Null as long as one of [first] hears it. Otherwise the server tells everybody else, as
/// far as there is anybody.
({String words, bool isGood})? _toldInstead(
  L10n l10n,
  FamilyState family,
  Member member,
  List<Member> first,
) {
  if (first.isEmpty || !first.every((person) => person.hearsNothing)) {
    return null;
  }
  final hasOthers = family.active.any(
    (other) => other.id != member.id && !other.hearsNothing,
  );
  return (
    words: l10n.closeInstead(who: hasOthers ? 'family' : 'nobody'),
    isGood: hasOthers,
  );
}

/// "Nermin için önce kim haber alsın?" Asks who is told first when something is wrong
/// with [memberId], saves by itself and closes when the server has it.
Future<void> showCloseContactsSheet(BuildContext context, String memberId) =>
    showFbSheet<void>(context, builder: (_) => _CloseContactsSheet(memberId));

class _CloseContactsSheet extends ConsumerStatefulWidget {
  const _CloseContactsSheet(this.memberId);

  final String memberId;

  @override
  ConsumerState<_CloseContactsSheet> createState() =>
      _CloseContactsSheetState();
}

class _CloseContactsSheetState extends ConsumerState<_CloseContactsSheet>
    with FbSending {
  /// In the order of the taps. Null until somebody has touched anything here.
  List<String>? _chosen;

  Future<void> _save(List<String> ids) async {
    final isSaved = await send(() async {
      await ref
          .read(apiProvider)
          .sendNow(
            'PUT',
            '${ref.read(familyPathProvider)}/members/${widget.memberId}'
                '/close-contacts',
            body: {'memberIds': ids},
          );
      await ref.read(familyProvider.notifier).refresh();
    });
    if (isSaved && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final member = family?.member(widget.memberId);
    if (family == null || member == null) {
      return const FbSheet(children: [FbGone()]);
    }
    final people = [
      for (final person in family.active)
        if (person.id != member.id) person,
    ];
    // Somebody may leave the family while the sheet is open.
    List<String> stillHere(List<String> ids) => [
      for (final id in ids)
        if (people.any((person) => person.id == id)) id,
    ];
    final before = stillHere(member.closeContactIds);
    final chosen = stillHere(_chosen ?? before);
    return FbSheet(
      title: l10n.closeTitle(
        whose: family.isMe(member) ? 'mine' : 'theirs',
        name: context.format.isolate(member.name),
      ),
      actions: [
        if (problem case final problem?) FbProblem(problem),
        FbButton(
          l10n.coreSave,
          busy: isSending,
          // Whoever changes nothing also tells nobody about it.
          onPressed: listEquals(chosen, before)
              ? () => Navigator.of(context).pop()
              : () => unawaited(_save(chosen)),
        ),
      ],
      children: [
        FbGroup.people(
          footer:
              _toldInstead(
                l10n,
                family,
                member,
                listEquals(chosen, before)
                    ? family.alarmContactsOf(member)
                    : [
                        for (final person in people)
                          if (chosen.contains(person.id)) person,
                      ],
              )?.words ??
              l10n.closeNobody,
          children: [
            for (final person in people)
              _PersonRow(
                person,
                isMe: family.isMe(person),
                place: chosen.indexOf(person.id) + 1,
                onTap: () => setState(
                  () => _chosen = chosen.contains(person.id)
                      ? [...chosen.where((id) => id != person.id)]
                      : [...chosen, person.id],
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _PersonRow extends StatelessWidget {
  const _PersonRow(
    this.person, {
    required this.isMe,
    required this.place,
    required this.onTap,
  });

  final Member person;
  final bool isMe;

  /// From 1 on, 0 for whoever is not chosen.
  final int place;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    return MergeSemantics(
      child: Semantics(
        checked: place > 0,
        child: FbRow(
          leading: MemberAvatar(person, showState: person.hearsNothing),
          title: isMe
              ? context.l10n.coreNameYou(name: format.isolate(person.name))
              : person.name,
          subtitle: person.hearsNothing ? context.l10n.coreAppOff : null,
          onTap: onTap,
          trailing: Semantics(
            label: place > 0 ? format.number(place) : null,
            excludeSemantics: true,
            child: FbCheckMark.place(place, isIdle: person.hearsNothing),
          ),
        ),
      ),
    );
  }
}
