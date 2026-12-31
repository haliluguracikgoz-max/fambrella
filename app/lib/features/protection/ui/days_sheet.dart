import 'dart:async';

import 'package:fambrella/features/protection/data/link_days.dart';
import 'package:fambrella/features/protection/data/own_protection.dart';
import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How the connection of this phone was in the last days, and whether something arrives now.
Future<void> showLinkDays(BuildContext context) =>
    showFbSheet<void>(context, builder: (_) => const _DaysSheet());

class _DaysSheet extends ConsumerStatefulWidget {
  const _DaysSheet();

  @override
  ConsumerState<_DaysSheet> createState() => _DaysSheetState();
}

class _DaysSheetState extends ConsumerState<_DaysSheet> with FbSending {
  /// The message for a try is on its way.
  bool _isSent = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final days = ref.watch(linkDaysProvider).valueOrNull;
    if (days == null) return const FbSheet(children: [FbSkeletonRows()]);
    final causesIt =
        ref
            .watch(ownSettingsProvider)
            ?.missing
            .contains(PhoneSetting.battery) ??
        false;
    final worst = days.worst;
    return FbSheet(
      title: days.drops == 0
          ? l10n.protectionNeverDropped(days: days.days.length)
          : l10n.protectionDropped(days: days.days.length, n: days.drops),
      message: days.drops == 0
          ? null
          : l10n.protectionLongest(duration: format.duration(days.longest)),
      actions: [
        if (problem case final problem?) FbProblem(problem),
        if (_isSent) _Comes(l10n.protectionMessageComes),
        FbButton.outline(
          l10n.protectionTryMessage,
          busy: isSending,
          onPressed: () => unawaited(_try()),
        ),
      ],
      children: [
        for (final day in days.days)
          _DayRow(day, warns: causesIt && day == worst),
      ],
    );
  }

  Future<void> _try() async {
    setState(() => _isSent = false);
    final isSent = await send(
      () => ref
          .read(apiProvider)
          .sendNow('POST', '${ref.read(familyPathProvider)}/protection/test'),
    );
    if (isSent && mounted) setState(() => _isSent = true);
  }
}

class _Comes extends StatelessWidget {
  const _Comes(this.words);

  final String words;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Text(
      words,
      textAlign: TextAlign.center,
      style: context.type.caption.copyWith(color: context.colors.inkSoft),
    ),
  );
}

class _DayRow extends StatelessWidget {
  const _DayRow(this.day, {required this.warns});

  final LinkDay day;
  final bool warns;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final c = context.colors;
    final type = context.type;
    return MergeSemantics(
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 20),
          child: Row(
            spacing: FbSpace.x4,
            children: [
              Expanded(child: Text(format.weekday(day.day), style: type.body)),
              Text(
                day.drops == 0
                    ? l10n.protectionAlways
                    : l10n.protectionDay(
                        n: day.drops,
                        duration: format.duration(day.away),
                      ),
                style: type.body.copyWith(color: warns ? c.warn : c.inkSoft),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
