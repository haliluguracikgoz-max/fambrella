import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/today/data/today_plan.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The list of the day. All entries look alike, whatever feature they come from.
class TodayList extends StatefulWidget {
  const TodayList(this.items, {super.key});

  final List<TodayItem> items;

  @override
  State<TodayList> createState() => _TodayListState();
}

class _TodayListState extends State<TodayList> {
  static const _settleTime = Duration(milliseconds: 600);
  static const _freshTime = Duration(seconds: 2);

  late TodayPlan _plan = _planNow();
  bool _isUnfolded = false;

  /// Ticked or taken a moment ago. It keeps its place, so that one sees what has happened
  /// and can take it back.
  final _fresh = <String, Timer>{};

  /// After "Aldım" the light moves on, and the next "Aldım" may come to lie under the
  /// same finger. A second tap out of habit must not take that dose too.
  Timer? _settling;

  @override
  void didUpdateWidget(TodayList old) {
    super.didUpdateWidget(old);
    final before = {for (final item in old.items) item.id: item.status};
    for (final TodayItem(:id, :status) in widget.items) {
      final wasOpen = switch (before[id]) {
        null || TodayStatus.done => false,
        _ => true,
      };
      if (status == TodayStatus.done && wasOpen) _keepForAMoment(id);
    }
    final litBefore = _plan.litId;
    _plan = _planNow();
    if (_plan.litId != litBefore) _settle();
  }

  @override
  void dispose() {
    for (final timer in _fresh.values) {
      timer.cancel();
    }
    _settling?.cancel();
    super.dispose();
  }

  TodayPlan _planNow() =>
      TodayPlan.of(widget.items, clock.now(), fresh: {..._fresh.keys});

  void _keepForAMoment(String id) {
    _fresh[id]?.cancel();
    _fresh[id] = Timer(_freshTime, () {
      _fresh.remove(id);
      setState(() => _plan = _planNow());
      _settle();
    });
  }

  void _settle() {
    _settling?.cancel();
    _settling = Timer(_settleTime, () => setState(() => _settling = null));
  }

  @override
  Widget build(BuildContext context) => IgnorePointer(
    ignoring: _settling != null,
    child: AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.topCenter,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final item in _plan.running) _untimed(item, FbIcons.play),
          for (final item in _plan.allDay)
            _untimed(item, FbIcons.calendarBlank),
          if (_plan.folded.isNotEmpty) ...[
            _FoldRow(
              count: _plan.folded.length,
              isOpen: _isUnfolded,
              onTap: () => setState(() => _isUnfolded = !_isUnfolded),
            ),
            if (_isUnfolded)
              for (final item in _plan.folded)
                item.at == null ? _task(item) : _timed(item),
          ],
          ..._plan.timed.map(_timed),
          if (_plan.tasks.isNotEmpty) ...[
            const SizedBox(height: FbSpace.item),
            ..._plan.tasks.map(_task),
          ],
        ],
      ),
    ),
  );

  Widget _untimed(TodayItem item, IconData icon) {
    final person = item.person;
    return FbTimeRow.running(
      key: ValueKey(item.id),
      icon: person == null ? item.icon ?? icon : null,
      leading: person == null
          ? null
          : MemberAvatar(person, size: 28, showState: false),
      title: item.title,
      detail: item.detail,
      isLit: item.id == _plan.litId,
      trailing: person == null
          ? _faces(item)
          : Icon(item.icon ?? icon, size: 20, color: context.colors.inkSoft),
      actions: _buttons(item),
      onTap: item.onTap,
    );
  }

  Widget _timed(TodayItem item) => FbTimeRow(
    key: ValueKey(item.id),
    time: context.format.clock(item.at!),
    title: item.title,
    // Nobody has to know any more how it is taken.
    detail: item.status == TodayStatus.done ? null : item.detail,
    state: switch (item.status) {
      _ when item.id == _plan.litId => FbTimeState.lit,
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
    actions: _buttons(item),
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

  /// Only one of all buttons is filled.
  List<Widget> _buttons(TodayItem item) => [
    for (final (i, TodayAction(:label, :onPressed, :isBusy))
        in item.actions.indexed)
      if (i > 0) ...[
        // To put off what was missed comes too late.
        if (item.status != TodayStatus.missed)
          FbButton.quiet(
            label,
            dense: true,
            onPressed: onPressed,
            busy: isBusy,
          ),
      ] else if (item.id == _plan.mainId)
        FbButton(
          label,
          dense: true,
          expand: false,
          onPressed: onPressed,
          busy: isBusy,
        )
      else
        FbButton.outline(
          label,
          dense: true,
          expand: false,
          onPressed: onPressed,
          busy: isBusy,
        ),
  ];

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
