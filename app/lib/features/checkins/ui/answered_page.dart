import 'dart:async';

import 'package:fambrella/features/checkins/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// After my "İyiyim": who knows it now, and room for a few words. Nobody types before
/// they press.
class AnsweredPage extends ConsumerStatefulWidget {
  const AnsweredPage({required this.question, required this.family, super.key});

  final Checkin question;
  final FamilyState family;

  @override
  ConsumerState<AnsweredPage> createState() => _AnsweredPageState();
}

class _AnsweredPageState extends ConsumerState<AnsweredPage> {
  final _words = TextEditingController();
  bool _isSending = false;

  @override
  void initState() {
    super.initState();
    _words.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _words.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() => _isSending = true);
    await ref
        .read(checkinActionsProvider)
        .sayOk(question: widget.question, note: _words.text.trim());
    if (mounted) setState(() => _isSending = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final question = widget.question;
    final said = question.answerNote;
    final isSimple = ref.watch(simpleModeProvider);
    final hasWords = _words.text.trim().isNotEmpty;
    final (title, line) = _news(context, isSending: _isSending);
    return FbPage(
      bottom: FbButton(
        hasWords && said == null ? l10n.checkinsSend : l10n.coreDone,
        busy: _isSending,
        tall: isSimple,
        onPressed: hasWords && said == null
            ? () => unawaited(_send())
            : () => fbGoBack(context),
      ),
      body: FbPictureAbove.message(
        'success',
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(liveRegion: true, child: FbTitle(title, centered: true)),
            if (line != null) ...[
              const SizedBox(height: 6),
              FbWholeWords(
                balanced: true,
                child: Text(
                  line,
                  textAlign: TextAlign.center,
                  style: t.body.tinted(context.colors.inkSoft),
                ),
              ),
            ],
            if (said != null) ...[
              const SizedBox(height: FbSpace.x4),
              Text(
                l10n.checkinsQuote(note: said),
                textAlign: TextAlign.center,
                style: t.body,
              ),
            ] else if (!isSimple && _isRecent) ...[
              const SizedBox(height: FbSpace.group),
              FbTextField(
                controller: _words,
                label: l10n.checkinsAddWords,
                hint: l10n.checkinsWordsHint,
                maxLength: 300,
                maxLines: 4,
                minLines: 1,
                enabled: !_isSending,
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// Words that come later are a new "İyiyim" for the server.
  bool get _isRecent =>
      context.format.now.difference(widget.question.endedAt!) <
      const Duration(hours: 1);

  /// Nothing is said to have arrived before it has.
  (String, String?) _news(BuildContext context, {required bool isSending}) {
    final l10n = context.l10n;
    final family = widget.family;
    final people = [
      for (final id in {
        ...widget.question.fromIds,
        for (final one in widget.question.told) one.memberId,
      })
        if (id != family.myId) ?family.member(id),
    ];
    final names = context.format.names([
      for (final member in people) member.name,
    ]);
    final waits = ref.watch(okIsWaitingProvider) && !isSending;
    if (people.isEmpty) {
      return (
        l10n.checkinsGlad,
        waits ? l10n.checkinsSentLater : l10n.checkinsNobodyTold,
      );
    }
    return waits
        ? (
            l10n.checkinsHasNotHeard(n: people.length, names: names),
            l10n.checkinsSentLater,
          )
        : (l10n.checkinsHasHeard(n: people.length, names: names), null);
  }
}

/// After my "Yardım lazım": who knows it, whom I can call, and what an SOS would add.
class CalledPage extends StatelessWidget {
  const CalledPage({
    required this.question,
    required this.family,
    required this.onOk,
    required this.onSos,
    this.saysOk = false,
    super.key,
  });

  final Checkin question;
  final FamilyState family;
  final VoidCallback onOk;
  final VoidCallback onSos;
  final bool saysOk;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final helpers = [
      for (final one in question.helpers)
        if (family.member(one.memberId) case final member?)
          (member: member, reachedAt: one.reachedAt),
    ];
    return FbPage(
      title: l10n.checkinsYouAskedForHelp,
      subtitle: helpers.isEmpty ? l10n.checkinsTellingClose : null,
      bottom: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: FbSpace.item,
        children: [
          FbButton.emergency(
            l10n.checkinsStartSos,
            tall: true,
            onPressed: onSos,
          ),
          FbButton.outline(
            l10n.checkinsOk,
            tall: true,
            busy: saysOk,
            onPressed: onOk,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (:member, :reachedAt) in helpers)
            FbRow(
              leading: MemberAvatar(member, showState: false),
              title: member.name,
              subtitle: reachedAt == null
                  ? l10n.checkinsNotYet
                  : l10n.checkinsRangAt(time: format.clock(reachedAt)),
              trailing: canCall(member)
                  ? FbIconButton(
                      FbIcons.phone,
                      label: l10n.checkinsCallPerson(
                        name: format.isolate(member.name),
                      ),
                      onPressed: () => callPerson(member),
                    )
                  : null,
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Text(
              l10n.checkinsSosSaysMore,
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

/// The question went away without my answer. Whoever still wants to say something can.
class EndedPage extends ConsumerWidget {
  const EndedPage({
    required this.question,
    required this.family,
    required this.onOk,
    required this.onHelp,
    this.saysOk = false,
    this.callsForHelp = false,
    super.key,
  });

  final Checkin question;
  final FamilyState family;
  final VoidCallback onOk;
  final VoidCallback onHelp;
  final bool saysOk;
  final bool callsForHelp;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final (title, line) = _words(context);
    final sosId = question.endedBy == CheckinEnd.sos
        ? ref.watch(ownSosProvider).valueOrNull?.id
        : null;
    return FbPage(
      bottom: _mayAnswer(context)
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              spacing: FbSpace.item,
              children: [
                FbButton(
                  l10n.checkinsOk,
                  tall: true,
                  busy: saysOk,
                  onPressed: callsForHelp ? null : onOk,
                ),
                FbButton.emergency(
                  l10n.checkinsHelp,
                  tall: true,
                  busy: callsForHelp,
                  onPressed: saysOk ? null : onHelp,
                ),
              ],
            )
          : sosId != null
          ? FbButton(
              l10n.checkinsOpenSos,
              onPressed: () => unawaited(context.push(Links.sos(sosId))),
            )
          : FbButton(l10n.coreDone, onPressed: () => fbGoBack(context)),
      body: FbMessage(
        picture: switch (question.endedBy) {
          CheckinEnd.sos => 'sos',
          CheckinEnd.answer || null => null,
          _ => 'success',
        },
        icon: FbIcons.clock,
        title: title,
        body: line,
      ),
    );
  }

  (String, String?) _words(BuildContext context) {
    final l10n = context.l10n;
    final by = family.member(question.closedBy ?? '');
    final name = context.format.isolate(by?.name ?? l10n.checkinsSomebody);
    final still = _mayAnswer(context) ? l10n.checkinsStillAnswer : null;
    return switch (question.endedBy) {
      CheckinEnd.activity => (
        l10n.checkinsClosedByItself,
        l10n.checkinsSawActivity,
      ),
      CheckinEnd.arrival => (
        l10n.checkinsClosedByItself,
        l10n.checkinsSawArrival,
      ),
      CheckinEnd.sos => (l10n.checkinsYouStartedSos, null),
      CheckinEnd.withdrawn when by == null => (l10n.checkinsTakenBack, still),
      CheckinEnd.withdrawn => (l10n.checkinsTakenBackBy(name: name), still),
      CheckinEnd.settled => (l10n.checkinsSaysYouTalked(name: name), still),
      CheckinEnd.answer ||
      null => (l10n.checkinsClosed, l10n.checkinsClosedAfter),
    };
  }

  /// For a day the server hears both answers, although nobody waits any more.
  bool _mayAnswer(BuildContext context) =>
      question.state != CheckinState.ok &&
      question.endedBy != CheckinEnd.sos &&
      context.format.now.difference(
            question.endedAt ?? question.askedAt.add(const Duration(hours: 12)),
          ) <
          const Duration(hours: 24);
}
