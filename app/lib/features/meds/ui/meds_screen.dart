import 'dart:async';

import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/meds/meds_links.dart';
import 'package:fambrella/features/meds/ui/give_answer.dart';
import 'package:fambrella/features/meds/ui/hearers_row.dart';
import 'package:fambrella/features/meds/ui/med_row.dart';
import 'package:fambrella/features/meds/ui/waiting_doses.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// The medicines of one person: what is due, what they take, how the week went. On
/// one's own page also the others whose medicines one may see.
class MedsScreen extends ConsumerWidget {
  const MedsScreen({super.key}) : _of = _mine;

  MedsScreen.of(String memberId, {super.key}) : _of = ((_) => memberId);

  /// The page of the person whose medicine it is. Links name only the medicine.
  MedsScreen.withMed(String medId, {super.key})
    : _of = ((meds) => meds.ownerOf(medId));

  final String? Function(FamilyMeds meds) _of;

  static String? _mine(FamilyMeds meds) => meds.family.myId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(familyMedsProvider);
    return FbLiveBuilder(
      builder: (context) {
        final l10n = context.l10n;
        final all = value.hasError ? null : value.valueOrNull?.value;
        if (all == null) {
          return FbPage(
            title: l10n.medsTitle,
            body: _Data(value, builder: (_) => const SizedBox.shrink()),
          );
        }
        final family = all.family;
        final id = _of(all);
        final person = id == null ? null : family.member(id);
        if (person == null ||
            !person.isActive ||
            !family.canSee(person, Private.meds)) {
          return const FbPage(body: FbGone());
        }
        final isMe = family.isMe(person);
        final canEdit = family.canEdit(person, Editable.meds);
        final meds = all.of(person.id);
        final words = MedsWords.of(context);
        final isEmpty = meds.meds.isEmpty && meds.lastWeek.isEmpty;
        final isOff = meds.isOff && meds.meds.isNotEmpty;
        void add() =>
            unawaited(context.push(MedsLinks.add(of: isMe ? null : person.id)));
        return FbPage(
          title: !isMe
              ? person.name
              : meds.meds.isEmpty
              ? l10n.medsTitle
              : words.mine(meds),
          subtitle: isMe || isEmpty || isOff ? null : words.theirs(meds),
          actions: [
            if (canEdit && meds.meds.isNotEmpty)
              FbIconButton(FbIcons.plus, label: l10n.medsAdd, onPressed: add),
          ],
          bottom: canEdit && meds.meds.isEmpty
              ? FbButton(l10n.medsAdd, onPressed: add)
              : null,
          onRefresh: () => refreshMeds(ref),
          body: _Data(
            value,
            builder: (_) => _Content(
              person: person,
              meds: meds,
              others: isMe ? all.others : const [],
              isMe: isMe,
              canEdit: canEdit,
              family: family,
            ),
          ),
        );
      },
    );
  }
}

class _Data extends ConsumerWidget {
  const _Data(this.value, {required this.builder});

  final AsyncValue<Cached<FamilyMeds>> value;
  final WidgetBuilder builder;

  @override
  Widget build(BuildContext context, WidgetRef ref) => FbData(
    value: value,
    onRetry: () => unawaited(refreshMeds(ref)),
    skeleton: const FbSkeletonRows(count: 3, avatar: false),
    builder: (context, _) => builder(context),
  );
}

class _Content extends ConsumerWidget {
  const _Content({
    required this.person,
    required this.meds,
    required this.others,
    required this.isMe,
    required this.canEdit,
    required this.family,
  });

  final Member person;
  final PersonMeds meds;
  final List<PersonMeds> others;
  final bool isMe;
  final bool canEdit;
  final FamilyState family;

  Future<void> _agree(BuildContext context, WidgetRef ref) async {
    final hasAgreed = await ensureHealthConsent(context);
    if (hasAgreed && context.mounted) await refreshMeds(ref);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final week = MedsWords.of(context).week(meds.lastWeek);
    final asked = isMe && ref.watch(healthAskedProvider) != null
        ? HealthAskedRow(onTap: () => unawaited(_agree(context, ref)))
        : null;
    if (meds.meds.isEmpty && week == null && others.isEmpty) {
      final empty = FbEmpty(
        picture: 'meds',
        title: isMe
            ? l10n.medsEmptyTitle
            : l10n.medsEmptyTitleOther(
                name: context.format.isolate(person.name),
              ),
        body: isMe ? l10n.medsEmptyBody : l10n.medsEmptyBodyOther,
      );
      if (asked == null) return empty;
      return IntrinsicHeight(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            asked,
            Expanded(child: empty),
          ],
        ),
      );
    }
    final worrying = [
      for (final other in others)
        if (other.missed != null) other,
    ];
    final calm = [
      for (final other in others)
        if (other.missed == null) other,
    ];
    final missed = meds.missed;
    final waiting = isMe
        ? meds.waiting
        : [
            if (canEdit)
              for (final slot in meds.waiting)
                if (slot.isDue) slot,
          ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ?asked,
        if (!isMe && meds.isOff && meds.meds.isNotEmpty) ...[
          AppOffRow(person, title: l10n.medsStopped),
          const SizedBox(height: 12),
        ],
        if (!isMe && missed != null)
          _AfterMissed(person: person, slot: missed, canEdit: canEdit),
        if (waiting.isNotEmpty) ...[
          WaitingDoses(slots: waiting, isMine: isMe),
          const SizedBox(height: 20),
        ],
        if (worrying.isNotEmpty) ...[
          _People(worrying, family: family),
          const SizedBox(height: 22),
        ],
        FbGroup.plain(
          children: [
            for (final med in meds.meds)
              MedRow(
                med: med,
                meds: meds,
                person: person.name,
                onTap: canEdit
                    ? () => unawaited(context.push(MedsLinks.edit(med.id)))
                    : null,
              ),
            if (week != null)
              FbRow(
                title: week,
                arrow: true,
                onTap: () =>
                    unawaited(context.push(MedsLinks.week(of: person.id))),
              ),
            // Their page says it always, this one when nobody comes any more.
            if (isMe && meds.meds.isNotEmpty && Hearers(family, person).isLost)
              HearersRow(family, person),
          ],
        ),
        if (calm.isNotEmpty) ...[
          const SizedBox(height: 22),
          _People(calm, family: family),
        ],
        Padding(
          padding: FbSpace.page.copyWith(top: 24),
          child: Text(
            l10n.healthDisclaimer,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ),
      ],
    );
  }
}

/// What to do about it: call first, then "Aldı" for what one heard on the phone. Both
/// leave with the answer.
class _AfterMissed extends ConsumerWidget {
  const _AfterMissed({
    required this.person,
    required this.slot,
    required this.canEdit,
  });

  final Member person;
  final DoseSlot slot;
  final bool canEdit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final phone = person.phone;
    final buttons = [
      if (phone != null)
        FbButton(
          l10n.medsCall,
          icon: FbIcons.phone,
          onPressed: () => unawaited(
            quietly(() => launchUrl(Uri(scheme: 'tel', path: phone))),
          ),
        ),
      if (canEdit)
        FbButton.outline(
          l10n.medsTheyTook,
          onPressed: () => giveAnswer(context, ref, slot, DoseAnswer.taken),
        ),
    ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: FbSpace.page.copyWith(bottom: 20),
      child: Row(
        spacing: 12,
        children: [for (final button in buttons) Expanded(child: button)],
      ),
    );
  }
}

/// One line for everybody whose medicines I may see.
class _People extends StatelessWidget {
  const _People(this.people, {required this.family});

  final List<PersonMeds> people;
  final FamilyState family;

  @override
  Widget build(BuildContext context) {
    final words = MedsWords.of(context);
    return FbGroup.people(
      children: [
        for (final meds in people)
          if (family.member(meds.memberId) case final member?)
            FbRow(
              leading: MemberAvatar(member, showState: meds.isOff),
              title: member.name,
              subtitle: words.theirs(meds),
              subtitleColor: meds.missed != null || meds.isOff
                  ? context.colors.warn
                  : null,
              onTap: () => unawaited(context.push(MedsLinks.of(member.id))),
            ),
      ],
    );
  }
}
