import 'package:fambrella/features/today/data/today_plan.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The list of the day. All entries look alike, whatever feature they come from.
class TodayList extends StatefulWidget {
  const TodayList(this.plan, {super.key});

  final TodayPlan plan;

  @override
  State<TodayList> createState() => _TodayListState();
}

class _TodayListState extends State<TodayList> {
  bool _isUnfolded = false;

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final count = plan.folded.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final item in plan.running)
          FbTimeRow.running(
            key: ValueKey(item.id),
            icon: item.icon ?? FbIcons.play,
            title: item.title,
            detail: item.detail,
            isLit: item.id == plan.litId,
            trailing: _end(item),
            actions: item.actions?.call(context) ?? const [],
            onTap: item.onTap,
          ),
        if (_isUnfolded)
          for (final item in plan.folded) _timed(item)
        else if (count > 0)
          FbTimeRow(
            time: '',
            title: context.l10n.todayDone(n: count),
            state: FbTimeState.past,
            trailing: Icon(
              FbIcons.caretDown,
              size: 18,
              color: context.colors.inkSoft,
            ),
            onTap: () => setState(() => _isUnfolded = true),
          ),
        for (final item in plan.timed) _timed(item),
        if (plan.tasks.isNotEmpty && plan.timed.isNotEmpty)
          const SizedBox(height: FbSpace.item),
        for (final item in plan.tasks)
          FbTimeRow.task(
            key: ValueKey(item.id),
            title: item.title,
            detail: item.detail,
            isDone: item.status == TodayStatus.done,
            trailing: _faces(item),
            onTick: item.onTick ?? (_) {},
            onTap: item.onTap,
          ),
      ],
    );
  }

  Widget _timed(TodayItem item) => FbTimeRow(
    key: ValueKey(item.id),
    time: context.format.clock(item.at!),
    title: item.title,
    detail: item.detail,
    state: switch (item.status) {
      _ when item.id == widget.plan.litId => FbTimeState.lit,
      TodayStatus.done => FbTimeState.past,
      TodayStatus.missed => FbTimeState.missed,
      _ => FbTimeState.open,
    },
    trailing: _end(item),
    actions: item.actions?.call(context) ?? const [],
    onTap: item.onTap,
  );

  Widget? _end(TodayItem item) => item.status == TodayStatus.done
      ? Icon(FbIcons.check, size: 20, color: context.colors.inkSoft)
      : _faces(item);

  Widget? _faces(TodayItem item) => item.people.isEmpty
      ? null
      : FbAvatarStack(
          people: [
            for (final member in item.people)
              (
                name: member.name,
                colorIndex: member.colorIndex,
                photoUrl: member.photoUrl,
              ),
          ],
        );
}
