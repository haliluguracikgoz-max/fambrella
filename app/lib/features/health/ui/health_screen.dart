import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/birth_sheet.dart';
import 'package:fambrella/features/health/ui/card_parts.dart';
import 'package:fambrella/features/health/ui/line_sheets.dart';
import 'package:fambrella/features/health/ui/share_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The one choice, whether the card can be read on the locked phone, and below it the
/// card itself: exactly what a stranger reads there. No form and no preview, because
/// what is changed here is what stands there.
///
/// In a build without health data it is the emergency card: the name and whom to call.
class HealthScreen extends ConsumerWidget {
  const HealthScreen({super.key}) : memberId = null;
  const HealthScreen.of(String this.memberId, {super.key});

  /// Null for one's own.
  final String? memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final person = memberId == null ? family?.me : family?.member(memberId!);
    final isMe = memberId == null || memberId == family?.myId;
    final title = !FbBuild.health
        ? l10n.healthEmergencyCard
        : isMe
        ? l10n.healthMine
        : l10n.healthTitle;
    if (family == null) {
      return FbPage(
        title: title,
        body: FbData(
          value: ref.watch(familyProvider),
          onRetry: () => ref.invalidate(familyProvider),
          skeleton: const CardSkeleton(),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    if (person == null ||
        !person.isActive ||
        !family.canSee(person, Private.health)) {
      return const FbPage(body: FbGone());
    }

    final provider = healthCardProvider(person.id);
    final value = ref.watch(provider);
    final card = value.hasError ? null : value.valueOrNull?.value;
    return FbPage(
      title: title,
      subtitle: card != null && card.isWaiting
          ? l10n.healthWaiting(name: context.format.isolate(person.name))
          : null,
      actions: [
        if (FbBuild.health && card != null && !card.isWaiting && !card.isEmpty)
          FbIconButton(
            FbIcons.shareNetwork,
            label: l10n.healthShare,
            onPressed: () => unawaited(
              showFbSheet<void>(
                context,
                builder: (_) => ShareSheet(person, card),
              ),
            ),
          ),
      ],
      onRefresh: () => ref.read(provider.notifier).refresh(),
      body: FbData(
        value: value,
        onRetry: () => ref.invalidate(provider),
        skeleton: const CardSkeleton(),
        builder: (context, card) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (FbBuild.health && isMe)
              HealthAskedRow(
                onTap: () => unawaited(_agree(context, ref, person.id)),
              ),
            _Readable(person, card, isMe: isMe),
            const SizedBox(height: 12),
            _Card(family, person, card),
          ],
        ),
      ),
    );
  }
}

/// Asks whether we may store such things at all. True after a yes, with everything on
/// the card that others had entered until then.
Future<bool> _agree(
  BuildContext context,
  WidgetRef ref,
  String memberId,
) async {
  final hadAgreed =
      ref.read(userProvider)?.agreesTo(ConsentKind.health) ?? false;
  if (hadAgreed) return true;
  if (!await ensureHealthConsent(context) || !context.mounted) return false;
  await ref.read(healthCardProvider(memberId).notifier).refresh();
  return context.mounted;
}

/// The switch. It belongs to the person alone, whoever else fills in the card.
class _Readable extends ConsumerWidget {
  const _Readable(this.person, this.card, {required this.isMe});

  final Member person;
  final HealthCard card;
  final bool isMe;

  Future<void> _set(
    BuildContext context,
    WidgetRef ref, {
    required bool isReadable,
  }) async {
    try {
      await changeHealthCard(
        ref,
        person.id,
        (card) => card.change(isReadable: isReadable),
      );
    } on ApiError catch (error) {
      if (context.mounted) showFbToast(context, error.text(context.l10n));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return FbSwitchRow(
      title: l10n.healthReadable,
      subtitle: !isMe
          ? l10n.healthOnlyThey(name: context.format.isolate(person.name))
          : card.isReadable
          ? l10n.healthReadableWhy
          : FbBuild.health
          ? l10n.healthPrivate
          : l10n.healthNoHelp,
      // Android writes out one thing on the lock screen, and that has to be the card.
      note: isMe && card.isReadable ? l10n.healthReadableAlone : null,
      value: card.isReadable,
      onChanged: isMe
          ? (value) => unawaited(_set(context, ref, isReadable: value))
          : null,
    );
  }
}

/// What stands on the locked phone, in the same words and the same order. Whoever may
/// fill it in also sees what is still empty.
class _Card extends ConsumerWidget {
  const _Card(this.family, this.person, this.card);

  final FamilyState family;
  final Member person;
  final HealthCard card;

  bool get _isMe => family.isMe(person);

  /// Opens the sheet behind a line.
  Future<void> _open(
    BuildContext context,
    WidgetRef ref,
    Widget Function(HealthCard card) sheet,
  ) async {
    if (_isMe && !await _agree(context, ref, person.id)) return;
    if (!context.mounted || !context.isInFront) return;
    final now = ref.read(healthCardProvider(person.id)).valueOrNull?.value;
    await showFbSheet<void>(context, builder: (_) => sheet(now ?? card));
  }

  Future<void> _openContact(
    BuildContext context,
    WidgetRef ref, [
    CardContact? contact,
  ]) async {
    final shown = ref.read(healthCardProvider(person.id).notifier);
    await showEmergencyContactSheet(
      context,
      person.id,
      contact: contact == null
          ? null
          : EmergencyContact(
              id: contact.id!,
              name: contact.name,
              phone: contact.phone,
              relation: contact.relation,
            ),
      explains: true,
    );
    if (context.mounted) unawaited(shown.refresh());
  }

  /// Everything about the person, in the order of the locked phone.
  List<Widget> _facts(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    VoidCallback open(Widget Function(HealthCard card) sheet) =>
        () => unawaited(_open(context, ref, sheet));

    final id = person.id;
    final canEdit = family.canEdit(person, Editable.health);
    final bloodGroup = open((card) => BloodSheet(id, card));
    final birth = open((card) => BirthSheet(person, card));
    final allergies = open((card) => ThingsSheet.allergies(id, card));
    final conditions = open((card) => ThingsSheet.conditions(id, card));
    final medicines = open((card) => MedicinesSheet(id, card));
    final note = open((card) => NoteSheet(id, card));

    final facts = [
      if (card.bloodType == null && canEdit)
        CardGap(l10n.healthAddBlood, onTap: bloodGroup),
      if (card.birthDate == null && canEdit)
        CardGap(l10n.healthAddBirth, onTap: birth),
      if (card.allergies.isNotEmpty)
        CardFact(
          l10n.healthAllergy(n: card.allergies.length),
          format.things(card.allergies),
          onTap: canEdit ? allergies : null,
        )
      else if (canEdit)
        CardGap(l10n.healthAddAllergy, onTap: allergies),
      if (card.conditions.isNotEmpty)
        CardFact(
          l10n.healthCondition(n: card.conditions.length),
          format.things(card.conditions),
          onTap: canEdit ? conditions : null,
        )
      else if (canEdit)
        CardGap(l10n.healthAddCondition, onTap: conditions),
      // They come from the plan. Whether they stand here is up to the person.
      if (card.medicines.isNotEmpty)
        if (card.showsMedicines)
          CardFact(
            l10n.healthMedicines,
            format.things(card.medicines.map((medicine) => medicine.name)),
            onTap: _isMe ? medicines : null,
          )
        else if (_isMe)
          CardGap(l10n.healthMedicinesHidden, onTap: medicines),
      if (card.note case final words?)
        CardFact(
          l10n.healthNote,
          format.isolate(words),
          onTap: canEdit ? note : null,
        )
      else if (canEdit)
        CardGap(l10n.healthAddNote, onTap: note),
    ];
    return [
      CardHead(
        person,
        birthDate: card.birthDate,
        bloodType: card.bloodType,
        onBirth: canEdit ? birth : null,
        onBlood: canEdit ? bloodGroup : null,
      ),
      for (final fact in facts) ...[
        const FbHairline(indent: FbSpace.margin),
        fact,
      ],
      if (facts.isEmpty && card.bloodType == null && card.birthDate == null)
        CardNote(l10n.healthNothing),
    ];
  }

  /// Buttons on the locked phone.
  static const _places = 3;

  List<Widget> _contacts(BuildContext context, WidgetRef ref) {
    final contacts = card.contacts;
    if (contacts == null) return const [];
    final c = context.colors;
    final canEdit = family.canEdit(person, Editable.emergencyContacts);
    final chosen = contacts.where((contact) => contact.id != null).length;
    return [
      for (final (i, contact) in contacts.indexed) ...[
        FbHairline(indent: i == 0 ? FbSpace.margin : 76),
        _contact(context, ref, contact, canEdit: canEdit),
      ],
      if (canEdit && chosen < _places) ...[
        FbHairline(indent: contacts.isEmpty ? FbSpace.margin : 76),
        FbRow(
          leading: SizedBox(
            width: 44,
            child: Icon(FbIcons.plus, color: c.inkSoft),
          ),
          title: context.l10n.healthAddPerson,
          titleColor: c.inkSoft,
          onTap: () => unawaited(_openContact(context, ref)),
        ),
      ],
    ];
  }

  Widget _contact(
    BuildContext context,
    WidgetRef ref,
    CardContact contact, {
    required bool canEdit,
  }) {
    final phone = PhoneNumber.parse(contact.phone);
    final member = family.active.firstWhereOrNull(
      (member) =>
          member.phone != null && PhoneNumber.parse(member.phone!) == phone,
    );
    final VoidCallback? onTap;
    if (contact.id != null) {
      onTap = canEdit
          ? () => unawaited(_openContact(context, ref, contact))
          : null;
    } else {
      onTap = member == null || family.isMe(member)
          ? null
          : () => unawaited(context.push(Links.person(member.id)));
    }
    return FbRow(
      leading: member == null
          ? FbAvatar(name: contact.name, colorIndex: null)
          : MemberAvatar(member, showState: false),
      title: contact.name,
      subtitle: contact.relation ?? context.format.phone(phone),
      onTap: onTap,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => CardPaper(
    children: [
      if (FbBuild.health) ..._facts(context, ref) else CardHead(person),
      ..._contacts(context, ref),
      if (FbBuild.health) CardNote(context.l10n.healthDisclaimer),
    ],
  );
}
