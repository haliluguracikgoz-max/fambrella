import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "İyi misin? Ayşe 5 dakikadır yanıt bekliyor": the question that waits for me. Two
/// answers and nothing else. The question over the lock screen looks the same, the
/// native side draws it.
class AnswerPage extends StatelessWidget {
  const AnswerPage({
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

  /// Pressed and on its way.
  final bool saysOk;
  final bool callsForHelp;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final askers = [for (final id in question.fromIds) ?family.member(id)];
    return FbLiveBuilder(
      builder: (context) {
        final title = _isFirstTime && askers.isNotEmpty
            ? l10n.checkinsTitle
            : l10n.checkinsAreYouOk;
        return Semantics(
          // It may come up by itself, above whatever was open.
          scopesRoute: true,
          namesRoute: true,
          explicitChildNodes: true,
          label: title,
          child: FbAlertPage(
            tone: FbAlertTone.question,
            top: askers.isEmpty ? const _Umbrella() : _Askers(askers),
            title: title,
            line: _line(context.format, askers),
            below: _words(context, askers),
            actions: [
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
          ),
        );
      },
    );
  }

  bool get _isFirstTime => !question.hasTaken(CheckinStep.louder);

  String? _line(FbFormat format, List<Member> askers) {
    final l10n = format.l10n;
    if (askers.isEmpty) {
      return switch (question.kind) {
        CheckinKind.inactivity => _quiet(format),
        CheckinKind.tripLate => l10n.checkinsLate,
        CheckinKind.ask => null,
      };
    }
    final names = format.names([for (final member in askers) member.name]);
    final hasWaited =
        question.kind == CheckinKind.ask &&
        format.now.difference(question.askedAt) >= const Duration(minutes: 1);
    return hasWaited
        ? l10n.checkinsWaits(
            n: askers.length,
            names: names,
            since: format.since(question.askedAt),
          )
        : l10n.checkinsAsking(n: askers.length, names: names);
  }

  String _quiet(FbFormat format) {
    final since = question.quietSince?.toLocal();
    return since == null || !DateUtils.isSameDay(since, format.now)
        ? format.l10n.checkinsQuietToday
        : format.l10n.checkinsQuietSince(time: format.clock(since));
  }

  Widget? _words(BuildContext context, List<Member> askers) {
    final written = question.note;
    if (written == null) return null;
    final note = context.format.isolate(written);
    final l10n = context.l10n;
    final writer = family.member(question.noteFromId ?? '');
    return Text(
      askers.length < 2 || writer == null
          ? l10n.checkinsQuote(note: note)
          : l10n.checkinsQuoteOf(
              name: context.format.isolate(writer.name),
              note: note,
            ),
      maxLines: 6,
      overflow: TextOverflow.ellipsis,
    );
  }
}

class _Askers extends StatelessWidget {
  const _Askers(this.people);

  final List<Member> people;

  @override
  Widget build(BuildContext context) {
    final size = people.length == 1 ? 112.0 : 72.0;
    return ExcludeSemantics(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        spacing: 4,
        children: [
          // Everybody else stands in the line below.
          for (final member in people.take(3))
            FbAlertFace(
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
              size: size,
            ),
        ],
      ),
    );
  }
}

/// Nobody in particular asks. In one colour, because the mark's own yellow would vanish.
class _Umbrella extends StatelessWidget {
  const _Umbrella();

  @override
  Widget build(BuildContext context) => ColorFiltered(
    colorFilter: ColorFilter.mode(context.colors.onSun, BlendMode.srcIn),
    child: const FbPicture('mark', height: 112, themed: false),
  );
}
