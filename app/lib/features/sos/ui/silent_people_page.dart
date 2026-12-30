import 'dart:async';

import 'package:fambrella/features/sos/data/silent_choice.dart';
import 'package:fambrella/features/sos/ui/behind_lock.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who gets a silent SOS. No other page, notification or file says that there is a
/// choice, because whoever is left out may be holding this phone.
class SilentPeoplePage extends StatelessWidget {
  const SilentPeoplePage({super.key});

  @override
  Widget build(BuildContext context) => const BehindLock(child: _Page());
}

class _Page extends ConsumerWidget {
  const _Page();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbPage(
      title: l10n.sosPeopleTitle,
      subtitle: l10n.sosPeopleOnlyYou,
      body: switch (ref.watch(silentChoiceProvider)) {
        AsyncValue(valueOrNull: final choice?) => _Choice(choice),
        AsyncValue(:final error?) => FbErrorState(
          error: error,
          onRetry: () => ref.invalidate(silentChoiceProvider),
        ),
        _ => const FbSkeletonRows(),
      },
    );
  }
}

class _Choice extends ConsumerWidget {
  const _Choice(this.choice);

  final SilentChoice choice;

  Future<void> _choose(
    BuildContext context,
    WidgetRef ref,
    SilentChoice next,
  ) async {
    final l10n = context.l10n;
    // Whoever was removed gets the text message only until the next change.
    final gone = choice.gone;
    if (gone.isNotEmpty) {
      final format = context.format;
      final isSure = await confirmFb(
        context,
        title: l10n.sosPeopleChangeTitle,
        message: l10n.sosPeopleChangeBody(
          n: gone.length,
          names: format.names([for (final name in gone) format.isolate(name)]),
        ),
        action: l10n.sosPeopleChange,
      );
      if (!isSure) return;
    }
    try {
      await ref.read(silentChoiceProvider.notifier).choose(next);
    } on ApiError catch (error) {
      if (context.mounted) showFbToast(context, error.text(l10n));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final people = ref.watch(familyNowProvider)?.others ?? const <Member>[];
    final contacts = FbBuild.sendSms
        ? ref.watch(myEmergencyContactsProvider) ?? const <EmergencyContact>[]
        : const <EmergencyContact>[];
    final ids = [for (final contact in contacts) contact.id];
    final reached = {
      for (final member in people)
        if (choice.reaches(member.id)) member.id,
    };
    final texted = {
      for (final id in ids)
        if (choice.texts(id)) id,
    };
    void say(SilentChoice next) => next.isEmpty(ids)
        ? showFbToast(context, l10n.sosPeopleNobody)
        : unawaited(_choose(context, ref, next));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
          child: FbSegments(
            options: {true: l10n.sosPeopleFamily, false: l10n.sosPeopleChosen},
            value: choice.to == null,
            onChanged: (isAll) {
              if (isAll == (choice.to == null)) return;
              say(isAll ? choice.forEverybody(ids) : choice.only(reached));
            },
          ),
        ),
        FbGroup.people(
          children: [
            for (final member in people)
              _Tick(
                name: member.name,
                face: MemberAvatar(member, showState: false),
                value: reached.contains(member.id),
                onChanged: (isOn) => say(
                  choice.only(
                    isOn
                        ? {...reached, member.id}
                        : reached.difference({member.id}),
                  ),
                ),
              ),
          ],
        ),
        if (contacts.isNotEmpty || choice.gone.isNotEmpty)
          FbGroup.people(
            title: l10n.sosPeopleContacts,
            children: [
              for (final contact in contacts)
                _Tick(
                  name: contact.name,
                  face: _Outsider(contact.name),
                  words: _wordsOf(context, contact, people),
                  value: texted.contains(contact.id),
                  onChanged: (isOn) => say(
                    choice.onlyContacts(
                      isOn
                          ? {...texted, contact.id}
                          : texted.difference({contact.id}),
                    ),
                  ),
                ),
              for (final name in choice.gone)
                _Tick(
                  name: name,
                  face: _Outsider(name),
                  words: l10n.sosPeopleGone,
                  value: true,
                ),
            ],
          ),
        for (final text in [
          l10n.sosPeopleLeftOut,
          if (contacts.isNotEmpty) l10n.sosPeopleOutside,
        ])
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Text(
              text,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
      ],
    );
  }

  /// "SMS ile", or why this contact was switched off.
  String _wordsOf(
    BuildContext context,
    EmergencyContact contact,
    List<Member> people,
  ) {
    final l10n = context.l10n;
    if (!choice.sameNumber.contains(contact.id)) return l10n.sosPeopleByText;
    for (final member in people) {
      if (choice.reaches(member.id)) continue;
      if (member.phone case final phone?
          when isSamePhone(phone, contact.phone)) {
        return l10n.sosPeopleSameNumber(
          name: context.format.isolate(member.firstName),
        );
      }
    }
    return l10n.sosPeopleSameNumberSomebody;
  }
}

/// Somebody with a round tick at the end. The whole row can be tapped.
class _Tick extends StatelessWidget {
  const _Tick({
    required this.name,
    required this.face,
    required this.value,
    this.words,
    this.onChanged,
  });

  final String name;
  final Widget face;
  final String? words;
  final bool value;

  /// Null for somebody who is no longer there.
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      checked: value,
      enabled: onChanged != null,
      child: FbRow(
        leading: face,
        title: context.format.isolate(name),
        subtitle: words,
        onTap: onChanged == null ? null : () => onChanged!(!value),
        trailing: ExcludeSemantics(child: FbCheckMark(value: value)),
      ),
    ),
  );
}

/// Whoever is not in the family has no colour, so that nobody takes them for the member
/// who has it.
class _Outsider extends StatelessWidget {
  const _Outsider(this.name);

  final String name;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: context.colors.line,
      ),
      child: Text(
        FbAvatar.initial(name),
        textScaler: TextScaler.noScaling,
        style: context.type.heading.tinted(context.colors.ink),
      ),
    ),
  );
}
