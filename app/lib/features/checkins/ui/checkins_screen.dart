import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/checkins/data/question_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whom I have asked and of whom I was told: one row per person with how it stands, and
/// at the end those whom no question reaches. The way to it is "Herkese sor".
class CheckinsScreen extends ConsumerWidget {
  const CheckinsScreen({this.known = const [], super.key});

  /// What was just asked, until the list has it.
  final List<Checkin> known;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final read = ref.watch(checkinsProvider);
    final family = ref.watch(familyNowProvider);
    final refresh = ref.read(checkinsProvider.notifier).refresh;
    final list = read.hasError ? null : read.valueOrNull?.value;
    final newest = family == null
        ? const <Checkin>[]
        : _newest([
            ...?list,
            for (final one in known)
              if (list?.every((other) => other.id != one.id) ?? true) one,
          ], family);
    final open = [
      for (final one in newest)
        if (one.isOpen) one,
    ];
    final mayAsk =
        family != null &&
        open.isEmpty &&
        family.others.any((one) => !one.hearsNothing);
    return FbPage(
      title: _title(context, family, newest, open),
      onRefresh: refresh,
      bottom: _bottom(
        context,
        ref,
        open,
        family,
        mayAsk: mayAsk,
        hasQuestions: newest.isNotEmpty,
      ),
      body: newest.isNotEmpty
          ? _Rows(newest, family!)
          : FbData(
              value: read,
              onRetry: refresh,
              builder: (_, _) => FbEmpty(
                picture: 'chat',
                title: l10n.checkinsEmpty,
                body: l10n.checkinsEmptyBody,
              ),
            ),
    );
  }

  /// The latest question to each of the others: who needs help, who has not answered,
  /// then everybody else, the newest first.
  static List<Checkin> _newest(List<Checkin> all, FamilyState family) {
    final sorted = all
        .where((one) => one.toId != family.myId)
        .where((one) => family.member(one.toId)?.isActive ?? false)
        .sorted((a, b) => b.askedAt.compareTo(a.askedAt));
    int rank(Checkin one) => one.state == CheckinState.help
        ? 0
        : one.isOpen
        ? 1
        : 2;
    final seen = <String>{};
    return [
      for (final one in sorted)
        if (seen.add(one.toId)) one,
    ].sorted((a, b) {
      final byRank = rank(a).compareTo(rank(b));
      return byRank != 0 ? byRank : b.askedAt.compareTo(a.askedAt);
    });
  }

  static String _title(
    BuildContext context,
    FamilyState? family,
    List<Checkin> newest,
    List<Checkin> open,
  ) {
    final l10n = context.l10n;
    if (family == null || newest.isEmpty) return l10n.checkinsTitle;
    String of(Checkin one) => QuestionWords(one, family, context.format).title;
    if (newest.first.state == CheckinState.help) return of(newest.first);
    if (open.length == 1) return of(open.single);
    if (open.isNotEmpty) return l10n.checkinsWaitingForMany(n: open.length);
    // Only when really everybody was asked, together and by somebody.
    final asked = newest.where(
      (one) =>
          newest.first.askedAt.difference(one.askedAt).abs() <
          const Duration(minutes: 1),
    );
    final others = family.active.length - 1;
    return others > 1 &&
            asked.length == others &&
            asked.every((one) => one.state == CheckinState.ok)
        ? l10n.checkinsAllOk
        : l10n.checkinsTitle;
  }

  Widget? _bottom(
    BuildContext context,
    WidgetRef ref,
    List<Checkin> open,
    FamilyState? family, {
    required bool mayAsk,
    required bool hasQuestions,
  }) {
    final l10n = context.l10n;
    if (mayAsk) {
      void ask() => context.pushReplacement(Links.askEverybody);
      // Filled, below "Herkes iyi", it would be taken for "Tamam", and it rings on every
      // phone.
      return hasQuestions
          ? FbButton.outline(
              l10n.checkinsAskAll,
              icon: FbIcons.handWaving,
              onPressed: ask,
            )
          : FbButton(
              l10n.checkinsAskAll,
              icon: FbIcons.handWaving,
              onPressed: ask,
            );
    }
    // Pressed by mistake: gone before anybody else hears of it.
    final mine = [
      for (final one in open)
        if (one.fromIds.contains(family?.myId) && one.told.isEmpty) one,
    ];
    if (mine.length < 2) return null;
    return LowerButtons(
      children: [
        ChangeButton(
          l10n.checkinsTakeAllBack,
          isQuiet: true,
          action: () {
            final actions = ref.read(checkinActionsProvider);
            return Future.wait([
              for (final one in mine) actions.takeBack(one.id),
            ]);
          },
          after: (context) {
            showFbToast(context, l10n.checkinsYouTookBack);
            fbGoBack(context);
          },
        ),
      ],
    );
  }
}

class _Rows extends StatelessWidget {
  const _Rows(this.questions, this.family);

  final List<Checkin> questions;
  final FamilyState family;

  @override
  Widget build(BuildContext context) => FbLiveBuilder(
    builder: (context) {
      final c = context.colors;
      final format = context.format;
      return FbGroup.people(
        children: [
          for (final question in questions)
            if (family.member(question.toId) case final person?)
              FbRow(
                leading: MemberAvatar(person, showState: false),
                title: person.name,
                subtitle: QuestionWords(question, family, format).line,
                subtitleColor: question.state == CheckinState.help
                    ? c.sosText
                    : null,
                value: format.moment(question.endedAt ?? question.askedAt),
                onTap: () =>
                    unawaited(context.push(Links.checkin(question.id))),
              ),
          // Otherwise one would wait for an answer that cannot come.
          for (final person in family.others)
            if (person.hearsNothing &&
                questions.every((one) => one.toId != person.id))
              FbRow(
                leading: MemberAvatar(person),
                title: person.name,
                subtitle: context.l10n.coreAppOff,
                trailing: canCall(person) ? CallButton(person) : null,
              ),
        ],
      );
    },
  );
}
