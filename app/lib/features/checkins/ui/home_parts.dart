import 'dart:async';

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/features/checkins/data/paths.dart';
import 'package:fambrella/features/checkins/data/question_words.dart';
import 'package:fambrella/features/checkins/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How long "Yardım lazım" of somebody stands at home. It has rung by then, and its page
/// stays.
const _helpStands = Duration(hours: 2);

List<Checkin> _known(WidgetRef ref) {
  final read = ref.watch(checkinsProvider);
  return read.hasError ? const [] : read.valueOrNull?.value ?? const [];
}

bool _callsForHelp(Checkin question, DateTime now) =>
    question.isCallForHelp && now.difference(question.endedAt!) < _helpStands;

/// Below the canopy: who needs help, the question that waits for me, and whoever has not
/// answered yet.
List<HomeBanner> questionBanners(WidgetRef ref) {
  final family = ref.watch(familyNowProvider);
  if (family == null) return const [];
  final questions = _known(ref);
  final now = clock.now();
  final toMe = questions.openTo(family.myId);
  final others = questions.where(
    (one) =>
        one.toId != family.myId && (family.member(one.toId)?.isActive ?? false),
  );
  final waiting = [
    for (final one in others)
      if (one.isOpen) one,
  ];
  return [
    for (final one in others)
      if (_callsForHelp(one, now))
        HomeBanner(
          id: 'help-${one.id}',
          priority: HomeBannerPriority.sos,
          at: one.endedAt,
          builder: (_) => _OthersBanner([one], family, isUrgent: true),
        ),
    if (toMe != null)
      HomeBanner(
        id: 'question-${toMe.id}',
        priority: HomeBannerPriority.question,
        // Before the questions I have asked myself.
        at: now,
        builder: (_) => _MyBanner(toMe, family),
      ),
    if (waiting.isNotEmpty)
      HomeBanner(
        id: 'asked',
        priority: HomeBannerPriority.question,
        at: waiting.map((one) => one.askedAt).max,
        builder: (_) => _OthersBanner(waiting, family),
      ),
  ];
}

/// Instead of where somebody is: they have not answered, or they need help.
PersonHeadline? questionHeadline(
  BuildContext context,
  WidgetRef ref,
  Member member,
) {
  final family = ref.watch(familyNowProvider);
  if (family == null || family.isMe(member)) return null;
  final now = context.format.now;
  final question = _known(ref).firstWhereOrNull(
    (one) => one.toId == member.id && (one.isOpen || _callsForHelp(one, now)),
  );
  if (question == null) return null;
  final words = QuestionWords(question, family, context.format);
  return PersonHeadline(
    title: words.title,
    line: question.isOpen
        ? words.waiting
        : context.format.sentence(context.format.ago(question.endedAt!)),
    rank: question.isOpen ? 20 : 30,
    link: Links.checkin(question.id),
  );
}

/// The question that waits for me, first of all in "Bugün".
TodayItems questionsOfToday(BuildContext context, WidgetRef ref) {
  final l10n = context.l10n;
  final family = ref.watch(familyNowProvider);
  return TodayItems.from(
    ref.watch(checkinsProvider),
    (questions) {
      final question = family == null ? null : questions.openTo(family.myId);
      if (question == null) return const [];
      final askers = [for (final id in question.fromIds) ?family!.member(id)];
      return [
        TodayItem(
          id: 'question-${question.id}',
          status: TodayStatus.due,
          icon: FbIcons.handWaving,
          title: askers.isEmpty ? l10n.checkinsAreYouOk : l10n.checkinsTitle,
          detail: askers.isEmpty
              ? null
              : l10n.checkinsAsking(
                  n: askers.length,
                  names: context.format.names([
                    for (final member in askers) member.name,
                  ]),
                ),
          people: askers,
          actions: [
            // "Yardım lazım" is one tap further, on the page of the question: here it would
            // stand too close to the other one.
            TodayAction(
              l10n.checkinsOk,
              onPressed: () => unawaited(
                ref.read(checkinActionsProvider).sayOk(question: question),
              ),
            ),
          ],
          onTap: () => unawaited(context.push(Links.checkin(question.id))),
        ),
      ];
    },
    refresh: ref.read(checkinsProvider.notifier).refresh,
  );
}

/// "İyiyim" to the whole family, without being asked.
Future<void> tellFamily(BuildContext context, WidgetRef ref) async {
  final sos = ref.read(ownSosProvider).valueOrNull;
  if (sos != null && sos.kind != SosKind.silent) {
    // Whoever knows of an emergency hears its end from its own page. Of a silent one
    // nothing may be seen here.
    unawaited(context.push(Links.sos(sos.id)));
    return;
  }
  final hasIt = await ref.read(checkinActionsProvider).sayOk();
  if (!context.mounted) return;
  showFbToast(
    context,
    hasIt
        ? context.l10n.checkinsFamilyTold
        : context.l10n.checkinsFamilyToldLater,
    icon: hasIt ? FbIcons.check : FbIcons.clock,
  );
}

/// "Nasılsın?" with its likely answer. The other one stands on its page.
class _MyBanner extends ConsumerWidget {
  const _MyBanner(this.question, this.family);

  final Checkin question;
  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final askers = [for (final id in question.fromIds) ?family.member(id)];
    return _Banner(
      people: askers,
      title: askers.isEmpty || question.hasTaken(CheckinStep.louder)
          ? l10n.checkinsAreYouOk
          : l10n.checkinsTitle,
      onTap: () => unawaited(context.push(Links.checkin(question.id))),
      action: FbButton(
        l10n.checkinsOk,
        dense: true,
        expand: false,
        onPressed: () => unawaited(_sayOk(context, ref, askers)),
      ),
    );
  }

  Future<void> _sayOk(
    BuildContext context,
    WidgetRef ref,
    List<Member> askers,
  ) async {
    // The banner is gone at once. What it says afterwards needs another place.
    final page = Navigator.of(context, rootNavigator: true).context;
    final hasIt = await ref
        .read(checkinActionsProvider)
        .sayOk(question: question);
    if (!page.mounted) return;
    final l10n = page.l10n;
    showFbToast(
      page,
      !hasIt
          ? l10n.checkinsSentLater
          : askers.isEmpty
          ? l10n.checkinsGlad
          : l10n.checkinsHasHeard(
              n: askers.length,
              names: page.format.names([
                for (final member in askers) member.name,
              ]),
            ),
      icon: hasIt ? FbIcons.check : FbIcons.clock,
    );
  }
}

/// Who has not answered yet, in the words of the page.
class _OthersBanner extends StatelessWidget {
  const _OthersBanner(this.questions, this.family, {this.isUrgent = false});

  final List<Checkin> questions;
  final FamilyState family;
  final bool isUrgent;

  @override
  Widget build(BuildContext context) => _Banner(
    people: [for (final one in questions) ?family.member(one.toId)],
    title: questions.length == 1
        ? QuestionWords(questions.single, family, context.format).title
        : context.l10n.checkinsWaitingForMany(n: questions.length),
    isUrgent: isUrgent,
    onTap: () => unawaited(
      context.push(
        questions.length == 1
            ? Links.checkin(questions.single.id)
            : checkinsPath,
      ),
    ),
  );
}

/// One line on the map in the form of `places/trip-banner`.
class _Banner extends StatelessWidget {
  const _Banner({
    required this.people,
    required this.title,
    required this.onTap,
    this.action,
    this.isUrgent = false,
  });

  final List<Member> people;
  final String title;
  final VoidCallback onTap;

  /// Instead of the arrow.
  final Widget? action;
  final bool isUrgent;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (fill, ink) = isUrgent ? (c.sos, c.onSos) : (c.card, c.ink);
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: FbRadius.cardAll,
          boxShadow: [fbShadow(context)],
        ),
        child: FbTap(
          onTap: onTap,
          color: fill,
          borderRadius: FbRadius.cardAll,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(10, 8, 12, 8),
              child: Row(
                spacing: FbSpace.item,
                children: [
                  facesOf(people, size: 36, max: 3) ??
                      const SizedBox.square(
                        dimension: 36,
                        child: FbPicture('mark-small', height: 32),
                      ),
                  Expanded(
                    child: FbWholeWords(
                      child: Text(title, style: context.type.label.tinted(ink)),
                    ),
                  ),
                  action ??
                      Icon(
                        FbIcons.caretRight,
                        size: 16,
                        color: isUrgent ? ink : c.inkSoft,
                      ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
