import 'dart:async';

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
  static const _settleTime = Duration(milliseconds: 600);

  bool _isUnfolded = false;

  /// After "Aldım" the light moves on, and the next "Aldım" may come to lie under the
  /// same finger. A second tap out of habit must not take that dose too.
  Timer? _settling;

  @override
  void didUpdateWidget(TodayList old) {
    super.didUpdateWidget(old);
    if (old.plan.litId == widget.plan.litId) return;
    _settling?.cancel();
    _settling = Timer(_settleTime, () => setState(() => _settling = null));
  }

  @override
  void dispose() {
    _settling?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    return IgnorePointer(
      ignoring: _settling != null,
      child: AnimatedSize(
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        curve: FbMotion.ease,
        alignment: Alignment.topCenter,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final item in plan.running) _untimed(item, FbIcons.play),
            for (final item in plan.allDay)
              _untimed(item, FbIcons.calendarBlank),
            if (plan.folded.isNotEmpty) ...[
              _FoldRow(
                count: plan.folded.length,
                isOpen: _isUnfolded,
                onTap: () => setState(() => _isUnfolded = !_isUnfolded),
              ),
              if (_isUnfolded) ...plan.folded.map(_timed),
            ],
            ...plan.timed.map(_timed),
            if (plan.tasks.isNotEmpty) ...[
              const SizedBox(height: FbSpace.item),
              ...plan.tasks.map(_task),
            ],
          ],
        ),
      ),
    );
  }

  Widget _untimed(TodayItem item, IconData icon) => FbTimeRow.running(
    key: ValueKey(item.id),
    icon: item.icon ?? icon,
    title: item.title,
    detail: item.detail,
    isLit: item.id == widget.plan.litId,
    trailing: _faces(item),
    actions: item.actions?.call(context) ?? const [],
    onTap: item.onTap,
  );

  Widget _timed(TodayItem item) => FbTimeRow(
    key: ValueKey(item.id),
    time: context.format.clock(item.at!),
    title: item.title,
    // Nobody has to know any more how it is taken.
    detail: item.status == TodayStatus.done ? null : item.detail,
    state: switch (item.status) {
      _ when item.id == widget.plan.litId => FbTimeState.lit,
      TodayStatus.done => FbTimeState.past,
      TodayStatus.missed => FbTimeState.missed,
      _ => FbTimeState.open,
    },
    trailing: switch (item) {
      TodayItem(:final onTick?) => _Circle(item, onTick),
      TodayItem(status: TodayStatus.done) => Icon(
        FbIcons.check,
        size: 20,
        color: context.colors.inkSoft,
      ),
      _ => _faces(item),
    },
    actions: item.actions?.call(context) ?? const [],
    onTap: item.onTap,
  );

  Widget _task(TodayItem item) => FbTimeRow.task(
    key: ValueKey(item.id),
    title: item.title,
    detail: item.detail,
    isDone: item.status == TodayStatus.done,
    trailing: _faces(item),
    onTick: item.onTick!,
    onTap: item.onTap,
  );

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

/// "3 tamamlandı", for what is done and would push the present down.
class _FoldRow extends StatelessWidget {
  const _FoldRow({
    required this.count,
    required this.isOpen,
    required this.onTap,
  });

  final int count;
  final bool isOpen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final soft = context.colors.inkSoft;
    return Semantics(
      expanded: isOpen,
      child: FbTap(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(
            children: [
              SizedBox(
                width: FbTimeRow.wordsOf(context),
                child: Padding(
                  padding: FbSpace.page,
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Icon(FbIcons.check, size: 20, color: soft),
                  ),
                ),
              ),
              Expanded(
                child: Text(
                  context.l10n.todayDone(n: count),
                  style: context.type.body.tinted(soft),
                ),
              ),
              Icon(
                isOpen ? FbIcons.caretUp : FbIcons.caretDown,
                size: 20,
                color: soft,
              ),
              const SizedBox(width: FbSpace.margin),
            ],
          ),
        ),
      ),
    );
  }
}

/// The circle of a task that has a time and therefore no place for it in front.
class _Circle extends StatelessWidget {
  const _Circle(this.item, this.onTick);

  final TodayItem item;
  final ValueChanged<bool> onTick;

  @override
  Widget build(BuildContext context) {
    final isDone = item.status == TodayStatus.done;
    return Semantics(
      checked: isDone,
      label: item.title,
      child: InkResponse(
        onTap: () => onTick(!isDone),
        radius: FbSize.touch / 2,
        child: FbCheckMark(value: isDone),
      ),
    );
  }
}
