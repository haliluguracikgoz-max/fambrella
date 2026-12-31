import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/timers/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// My time ran out: who is being told, whose phone has it, and the way to say that all is
/// well.
class ToldPage extends ConsumerWidget {
  const ToldPage({
    required this.timer,
    required this.family,
    required this.onOk,
    this.saysOk = false,
    super.key,
  });

  final SafetyTimer timer;
  final FamilyState family;
  final VoidCallback onOk;
  final bool saysOk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final reached = {for (final one in timer.told) one.memberId: one.reachedAt};
    // Later also those who were told because nobody of the chosen could be reached.
    final people = [
      ...peopleOf(timer, family),
      for (final one in timer.told)
        if (!timer.alertIds.contains(one.memberId))
          ?family.member(one.memberId),
    ];
    return FbPage(
      title: timer.saidOk ? l10n.timersOkWaits : l10n.timersWeTold,
      subtitle: timer.saidOk ? l10n.checkinsSentLater : l10n.timersSayOk,
      bottom: LowerButtons(
        children: [
          FbButton(l10n.timersOk, tall: true, busy: saysOk, onPressed: onOk),
          FbButton.emergency(
            l10n.timersSos,
            tall: true,
            onPressed: () => unawaited(startSos(context, ref)),
          ),
        ],
      ),
      body: FbGroup.people(
        children: [
          for (final member in people)
            FbRow(
              leading: MemberAvatar(member, showState: false),
              title: member.name,
              subtitle: switch (reached[member.id]) {
                final at? => l10n.checkinsRangAt(time: format.clock(at)),
                null => l10n.checkinsNotYet,
              },
              trailing: canCall(member) ? CallButton(member) : null,
            ),
        ],
      ),
    );
  }
}

/// Where the person was last, when no map of the family shows them to me.
class SeenAt {
  const SeenAt({this.point, this.place});

  final LocPoint? point;
  final String? place;
}

/// The timer of somebody else ran out, and I am one of those they chose: what is known,
/// step by step. Calling is always the better way, so it is the main action.
class TheirPage extends StatelessWidget {
  const TheirPage({
    required this.timer,
    required this.family,
    this.seen,
    this.savedAt,
    this.onRefresh,
    super.key,
  });

  final SafetyTimer timer;
  final FamilyState family;

  /// Null when they are on the map of the family on screen.
  final SeenAt? seen;

  /// Without internet: how old this is.
  final DateTime? savedAt;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final person = family.member(timer.memberId);
    final name = format.isolate(person?.name ?? l10n.checkinsSomebody);
    final isWell = timer.status == TimerStatus.done;
    final point = seen?.point;
    final whatHappened = [
      (
        at: timer.startedAt,
        row: FbTimeRow(
          time: format.clock(timer.startedAt),
          title: l10n.timersTheyStarted,
          detail: timer.note == null
              ? null
              : l10n.timersQuote(note: format.isolate(timer.note!)),
          state: FbTimeState.past,
        ),
      ),
      (
        at: timer.endsAt,
        row: FbTimeRow(
          time: format.clock(timer.endsAt),
          title: l10n.timersTimeIsUp,
          state: FbTimeState.past,
        ),
      ),
      if (_told(context) case final told?) (at: timer.alertedAt!, row: told),
      // Older than all the rest when their phone has been off for long.
      if (point != null && seen?.place != null)
        (
          at: point.at,
          row: FbTimeRow(
            time: format.clock(point.at),
            title: seen!.place!,
            state: FbTimeState.past,
          ),
        ),
      if (timer.finishedAt case final at?)
        (
          at: at,
          row: FbTimeRow(
            time: format.clock(at),
            title: isWell
                ? l10n.timersOk
                : _isLapsed
                ? l10n.timersLapsed
                : l10n.timersStopped,
            trailing: isWell && person != null ? facesOf([person]) : null,
          ),
        ),
    ].sortedBy<DateTime>((one) => one.at);
    return FbPage(
      title: isWell
          ? l10n.timersIsOk(name: name)
          : timer.isOver
          ? l10n.timersStopped
          : l10n.timersNoAnswer(name: name),
      onRefresh: onRefresh,
      bottom: isWell || person == null
          ? null
          : LowerButtons(
              children: [
                if (canCall(person))
                  FbButton(
                    l10n.timersCall,
                    icon: FbIcons.phone,
                    onPressed: () => callPhone(context, person.phone!),
                  ),
                if (seen == null)
                  FbButton.outline(
                    l10n.timersShowOnMap,
                    icon: FbIcons.mapPin,
                    onPressed: () =>
                        unawaited(context.push(Links.member(person.id))),
                  )
                else if (point != null)
                  FbButton.outline(
                    l10n.sosDirections,
                    icon: FbIcons.navigationArrow,
                    onPressed: () => showWay(
                      context,
                      GeoPoint(point.lat, point.lng),
                      person.name,
                    ),
                  ),
              ],
            ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (savedAt case final at?)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
              child: FbOfflineNote(since: at),
            ),
          for (final (at: _, :row) in whatHappened) row,
        ],
      ),
    );
  }

  /// The alert ends by itself after twelve hours, or because an SOS took over.
  bool get _isLapsed =>
      timer.finishedAt!.difference(timer.alertedAt ?? timer.finishedAt!) >=
      const Duration(hours: 12);

  FbTimeRow? _told(BuildContext context) {
    final at = timer.alertedAt;
    if (at == null || timer.told.isEmpty) return null;
    final l10n = context.l10n;
    final format = context.format;
    final others = [
      for (final one in timer.told)
        if (one.memberId != family.myId)
          if (family.member(one.memberId) case final member?)
            (member: member, hasIt: one.reachedAt != null),
    ];
    final people = [for (final one in others) one.member];
    final still = [
      for (final one in others)
        if (!one.hasIt) one.member,
    ];
    final isMe = timer.told.any((one) => one.memberId == family.myId);
    return FbTimeRow(
      time: format.clock(at),
      title: people.isEmpty
          ? l10n.checkinsYouWereTold
          : isMe
          ? l10n.checkinsYouAndWereTold(
              names: format.names([
                l10n.checkinsYou,
                for (final member in people) member.name,
              ]),
            )
          : l10n.checkinsWasTold(
              n: people.length,
              names: namesOf(people, format),
            ),
      detail: timer.isOver || still.isEmpty
          ? null
          : l10n.checkinsNotYetFor(
              n: still.length,
              names: namesOf(still, format),
            ),
      state: timer.isOver ? FbTimeState.past : FbTimeState.lit,
      // The lit one is large and says the names, so the faces would stand below it alone.
      trailing: timer.isOver ? facesOf(people) : null,
    );
  }
}

/// Mine is over.
class StoppedPage extends StatelessWidget {
  const StoppedPage({this.timer, super.key});

  /// Null when only this is known: it does not run any more.
  final SafetyTimer? timer;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final hadTold = timer?.told.isNotEmpty ?? false;
    final isWell = timer?.status != TimerStatus.alerted;
    return FbPage(
      bottom: FbButton(l10n.coreDone, onPressed: () => fbGoBack(context)),
      body: Semantics(
        liveRegion: true,
        child: FbMessage(
          picture: isWell ? 'success' : 'timer',
          title: l10n.timersStopped,
          body: hadTold && isWell ? l10n.timersToldOk : null,
        ),
      ),
    );
  }
}
