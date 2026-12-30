import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Bugün": where somebody has been today, the newest first. Everything in it leads to
/// the whole day on the map.
class TodayPart extends ConsumerWidget {
  const TodayPart(this.member, {this.switchedOffAt, super.key});

  final Member member;

  /// When this person switched the protection off, if it is off now.
  final DateTime? switchedOffAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final read = ref.watch(
      historyProvider((memberId: member.id, day: ref.watch(dayProvider))),
    );
    final day = read.hasError ? null : read.valueOrNull?.value;
    void open([DateTime? at]) =>
        unawaited(context.push<void>(Links.memberHistory(member.id, at: at)));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 8),
        FbTap(
          onTap: open,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 6),
            child: Row(
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: Text(
                      context.format.sentence(l10n.coreToday),
                      style: t.heading,
                    ),
                  ),
                ),
                Icon(FbIcons.caretRight, size: 16, color: c.inkSoft),
              ],
            ),
          ),
        ),
        if (day != null && day.known.isNotEmpty)
          DayRows(
            day,
            switchedOffAt: switchedOffAt,
            onTap: (part) => open(part.middle),
          )
        else if (day != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 6, 20, 16),
            child: Text(
              l10n.historyEmptyToday,
              style: t.body.tinted(c.inkSoft),
            ),
          )
        // The page behind it says what went wrong and tries again.
        else if (!read.hasError)
          const DaySkeleton(count: 3),
        const SizedBox(height: 16),
      ],
    );
  }
}
