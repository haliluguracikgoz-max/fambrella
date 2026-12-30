import 'dart:async';

import 'package:fambrella/features/family/family_module.dart';
import 'package:fambrella/features/family/ui/actions_sheet.dart';
import 'package:fambrella/features/family/ui/appear_sheet.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/features/family/ui/person_menu.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One person of the family. It shows what the one who looks may see or change, see the
/// tables in `docs/FEATURES.md`, 21, and leaves the rest out without a word.
class PersonPage extends ConsumerWidget {
  const PersonPage(this.id, {super.key});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final member = family?.member(id);
    final rare = member == null
        ? const <RareAction>[]
        : rareActions(context, ref, family!, member);
    return FbPage(
      title: member?.name,
      subtitle: member == null ? null : personLine(context, member),
      face: switch (member) {
        null => null,
        Member(isActive: true) => MemberAvatar(
          member,
          size: FbHead.faceSize,
          showState: member.isAppOff,
        ),
        _ => FreePlace(member.name, size: FbHead.faceSize),
      },
      onTitle: member != null && family!.canEdit(member, Editable.profile)
          ? () => unawaited(showAppearSheet(context, member))
          : null,
      titleHint: l10n.familyAppearHint,
      onRefresh: ref.read(familyProvider.notifier).refresh,
      actions: [
        if (rare.isNotEmpty)
          FbIconButton(
            FbIcons.dotsThree,
            label: l10n.coreMore,
            onPressed: () => unawaited(showActions(context, rare)),
          ),
      ],
      body: FbData(
        value: ref.watch(familyProvider),
        onRetry: ref.read(familyProvider.notifier).refresh,
        builder: (context, family) => switch (family.member(id)) {
          null => FbGone(title: l10n.familyPersonGone),
          final member => _Rows(family, member),
        },
      ),
    );
  }
}

class _Rows extends ConsumerWidget {
  const _Rows(this.family, this.member);

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final phone = switch (member.phone) {
      null || '' => null,
      final kept => PhoneNumber.parse(kept),
    };
    final isMe = family.isMe(member);
    final canEditPhone = family.canEdit(member, Editable.phone);
    void editPhone() => unawaited(showPhoneSheet(context, member: member));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (member.isAppOff && !isMe) _AppOff(member),
        FbGroup(
          children: [
            // One tap calls. Whoever may change the number finds that behind the dots.
            if (phone != null)
              FbRow(
                icon: FbIcons.phone,
                // Never broken in two, rather a little smaller.
                title: context.format.isolate(
                  '$phone'.replaceAll(' ', '\u00A0'),
                ),
                onTap: isMe ? editPhone : () => callNumber(phone.dialled),
              )
            else if (canEditPhone)
              FbRow(
                icon: FbIcons.phone,
                title: l10n.familyPhoneAdd,
                onTap: editPhone,
              ),
            if (family.canEdit(member, Editable.safety))
              _CloseContactsRow(family, member),
            if (family.canSee(member, Private.emergencyContacts))
              _EmergencyContactsRow(family, member),
          ],
        ),
        PersonRows(family: family, member: member),
        if (!isMe && family.canEdit(member, Editable.profile))
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
            child: Text(
              l10n.familyIsTold(name: context.format.isolate(member.name)),
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
      ],
    );
  }
}

/// Nobody may believe that somebody is protected whose app is closed: since when it is,
/// what has stopped and what still works. Not why.
class _AppOff extends ConsumerWidget {
  const _AppOff(this.member);

  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    // It counts for everybody or for nobody, so the own licence knows it.
    final hasAlarms = ref.watch(licenceProvider)?.hasAlarmsWhenOff ?? true;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, FbSpace.x6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          FbLiveBuilder(
            builder: (context) => Text(
              PersonWords.of(member, context.format).status(l10n),
              style: context.type.body,
            ),
          ),
          const SizedBox(height: FbSpace.x1),
          Text(
            hasAlarms ? l10n.coreAppOffMeans : l10n.coreAppOffMeansAll,
            style: context.type.body.tinted(context.colors.inkSoft),
          ),
        ],
      ),
    );
  }
}

/// Who hears first when something is wrong, as faces. Whose app is off is none of them.
class _CloseContactsRow extends StatelessWidget {
  const _CloseContactsRow(this.family, this.member);

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context) {
    final (:hearing, :trouble, :instead) = closeContactsNow(
      context,
      family,
      member,
    );
    return FbRow(
      icon: FbIcons.usersThree,
      title: context.l10n.familyClose(whose: family.whose(member)),
      subtitle: trouble,
      subtitleColor: context.colors.warn,
      note: instead,
      trailing: hearing.isEmpty
          ? null
          : FbAvatarStack(
              size: 32,
              people: [
                for (final person in hearing)
                  (
                    name: person.name,
                    colorIndex: person.colorIndex,
                    photoUrl: person.photoUrl,
                  ),
              ],
            ),
      onTap: () => unawaited(showCloseContactsSheet(context, member.id)),
    );
  }
}

class _EmergencyContactsRow extends ConsumerWidget {
  const _EmergencyContactsRow(this.family, this.member);

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final contacts = ref
        .watch(emergencyContactsProvider(member.id))
        .valueOrNull
        ?.value;
    return FbRow(
      icon: FbIcons.addressBook,
      title: context.l10n.familyEmergency(whose: family.whose(member)),
      value: contacts == null || contacts.isEmpty
          ? null
          : context.format.number(contacts.length),
      onTap: () => unawaited(context.push(contactsPath(member.id))),
    );
  }
}
