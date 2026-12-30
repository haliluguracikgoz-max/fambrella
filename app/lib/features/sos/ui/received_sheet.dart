import 'dart:async';

import 'package:fambrella/features/sos/data/how_far.dart';
import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/data/received_words.dart';
import 'package:fambrella/features/sos/data/sos.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Below the map: what is wrong, where, and the two things one can do about it. Pulled
/// up: how the person got there.
class ReceivedSheet extends ConsumerWidget {
  const ReceivedSheet({
    required this.sos,
    required this.myId,
    required this.family,
    required this.savedAt,
    required this.onShow,
    super.key,
  });

  final Sos sos;

  /// Who we are in the family of this emergency.
  final String? myId;

  /// The family of this emergency, when it is the one on screen.
  final FamilyState? family;

  /// Set without internet: from when everything here is.
  final DateTime? savedAt;

  /// Shows a point on the map.
  final ValueChanged<GeoPoint> onShow;

  bool get _isMine => myId == sos.memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.type;
    final places = family == null
        ? const <Place>[]
        : ref.watch(placesProvider).valueOrNull?.value ?? const <Place>[];
    final battery = family?.member(sos.memberId)?.presence?.battery;
    return FbLiveBuilder(
      every: const Duration(seconds: 10),
      builder: (context) {
        final format = context.format;
        final l10n = context.l10n;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Padding(
                    padding: const EdgeInsetsDirectional.only(
                      start: FbSpace.margin,
                      top: 4,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          liveRegion: true,
                          child: FbTitle(
                            sos.title(
                              format,
                              nameOf: (id) =>
                                  family?.member(id)?.name ??
                                  sos.responseOf(id)?.name,
                              isMine: _isMine,
                              myId: myId,
                            ),
                          ),
                        ),
                        if (sos.isSilent && sos.isRunning)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(
                              l10n.sosDontCall,
                              style: t.body.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        _Line(
                          sos.line(format, places),
                          battery: sos.isRunning ? battery : null,
                        ),
                        if (sos.note case final note?)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Text(
                              '“${format.isolate(note)}”',
                              style: t.body,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 4),
                  child: FbIconButton(
                    FbIcons.x,
                    label: l10n.coreClose,
                    onPressed: () => fbGoBack(context),
                  ),
                ),
              ],
            ),
            if (savedAt case final at?)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
                child: FbOfflineNote(since: at),
              ),
            const SizedBox(height: 20),
            if (!_isMine) _Answers(sos: sos, myId: myId),
            for (final other in ref.watch(othersInDangerProvider))
              if (other.id != sos.id) _Other(other),
            if (sos.isSilent)
              _WhoKnows(sos: sos, myId: myId, family: family)
            else if (sos.isRunning)
              for (final row in _coming(context, ref)) ...[
                row,
                const FbHairline(indent: 76),
              ],
            if (sos.isRunning) ...[
              EmergencyCallRow(at: sos.at, time: sos.point?.at),
              if (!_isMine) const OwnHelpRow(),
            ],
            if (sos.track.isNotEmpty)
              _Way(sos: sos, places: places, onShow: onShow),
            if (_mayEnd) _End(sos),
          ],
        );
      },
    );
  }

  /// Only an admin, only for somebody they look after, and never a silent one: whoever
  /// asked for help in silence ends it alone. The server decides the same.
  bool get _mayEnd =>
      sos.isRunning &&
      !sos.isSilent &&
      !_isMine &&
      (family?.canManage ?? false) &&
      (family?.member(sos.memberId)?.role.isLookedAfter ?? false);

  /// The others who are on their way, the nearest first. What we do ourselves says the
  /// button.
  List<Widget> _coming(BuildContext context, WidgetRef ref) {
    final format = context.format;
    final locations =
        ref.watch(locationsProvider).valueOrNull?.value ?? const Locations();
    final people = [
      for (final one in sos.responses)
        if (one.state == FbPersonState.coming && one.memberId != myId)
          (
            one,
            HowFar.of(locations[one.memberId]?.point, sos.at, now: format.now),
          ),
    ]..sort((a, b) => _metres(a.$2).compareTo(_metres(b.$2)));
    return [
      for (final (one, howFar) in people)
        FbRow(
          leading: _face(one),
          title: context.l10n.sosOneComing(name: format.isolate(one.name)),
          value: howFar?.short(format),
        ),
    ];
  }

  static double _metres(HowFar? howFar) => howFar?.metres ?? double.infinity;

  Widget _face(SosResponse one) =>
      _ResponseFace(one, family?.member(one.memberId));
}

class _ResponseFace extends StatelessWidget {
  const _ResponseFace(this.response, this.member);

  final SosResponse response;
  final Member? member;

  @override
  Widget build(BuildContext context) => FbAvatar(
    name: response.name,
    colorIndex: member?.colorIndex ?? response.name.length,
    photoUrl: member?.photoUrl,
    state: response.state,
  );
}

/// "Evden 1,2 km, 5 dakikadır · Pil %41"
class _Line extends StatelessWidget {
  const _Line(this.text, {this.battery});

  final String text;
  final BatteryLevel? battery;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final level = battery?.percent;
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(text: text),
          if (level != null) ...[
            const TextSpan(text: ' · '),
            TextSpan(
              text: context.format.battery(level).replaceAll(' ', '\u00A0'),
              // How long we will still know where this person is.
              style: level <= 15 ? TextStyle(color: c.warn) : null,
            ),
          ],
        ],
      ),
      style: context.type.body.tabular.tinted(c.inkSoft),
    );
  }
}

/// "Geliyorum", then the way there, and calling.
class _Answers extends ConsumerWidget {
  const _Answers({required this.sos, required this.myId});

  final Sos sos;
  final String? myId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isKnown =
        myId != null && sos.responseOf(myId!)?.state == FbPersonState.coming;
    final news = isKnown
        ? ComingNews.arrived
        : ref.watch(comingNewsProvider(sos.id));
    final isWaiting = sos.isRunning && news == ComingNews.waiting;
    final at = sos.at;
    final phone = sos.phone;
    final isSaid = news != null && news != ComingNews.sending;
    final say = sos.isRunning && !isSaid
        ? FbButton(
            l10n.sosComing,
            busy: news == ComingNews.sending,
            onPressed: () =>
                unawaited(ref.read(sosAnswersProvider).coming(sos)),
          )
        : null;
    final way = sos.isRunning && isSaid && at != null
        ? (isWaiting && phone != null ? FbButton.outline : FbButton.new)(
            l10n.sosDirections,
            icon: FbIcons.navigationArrow,
            onPressed: () => showWay(context, at, sos.name),
          )
        : null;
    final call = phone != null
        ? (isWaiting ? FbButton.new : FbButton.outline)(
            l10n.sosCallPerson,
            icon: FbIcons.phone,
            onPressed: () => callPhone(context, phone),
          )
        : null;
    // The person in danger does not know, but a call may still get through.
    final buttons = [
      if (isWaiting) ...[?call, ?way] else ...[?say, ?way, ?call],
    ];
    if (buttons.isEmpty && !isWaiting) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          if (isWaiting) _NotThereYet(sos.name),
          if (context.textScale > 1.15)
            ...buttons
          else
            Row(
              spacing: 12,
              children: [for (final button in buttons) Expanded(child: button)],
            ),
        ],
      ),
    );
  }
}

/// We said that we are coming, and nobody has heard it.
class _NotThereYet extends StatelessWidget {
  const _NotThereYet(this.name);

  /// Who is in danger.
  final String name;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return Semantics(
      liveRegion: true,
      child: MergeSemantics(
        child: Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 8,
            children: [
              // Large words need the whole width, so that the buttons below stay in sight.
              if (context.textScale <= 1.15)
                Icon(FbIcons.clock, size: 22, color: c.ink),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      context.l10n.checkinsHasNotHeard(
                        n: 1,
                        names: context.format.isolate(name),
                      ),
                      style: t.label,
                    ),
                    Text(
                      context.l10n.sosComingWaits,
                      style: t.caption.tinted(c.inkSoft),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Somebody else needs help at the same time.
class _Other extends StatelessWidget {
  const _Other(this.sos);

  final Sos sos;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      FbRow(
        leading: FbAvatar(
          name: sos.name,
          colorIndex: sos.colorIndex,
          photoUrl: sos.photoUrl,
          state: FbPersonState.sos,
        ),
        title: sos.title(context.format, nameOf: (_) => null),
        titleColor: context.colors.sosText,
        onTap: () => context.replace(Links.sos(sos.id)),
      ),
      const FbHairline(indent: 76),
    ],
  );
}

/// During a silent SOS: who else knows, and that it has to stay between them. Also when
/// it is over, because the reason for the silence may still be there.
class _WhoKnows extends ConsumerWidget {
  const _WhoKnows({
    required this.sos,
    required this.myId,
    required this.family,
  });

  final Sos sos;
  final String? myId;
  final FamilyState? family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final others = [
      for (final one in sos.responses)
        if (one.memberId != myId) one,
    ];
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: FbGroup.people(
        title: others.isEmpty ? null : l10n.sosWhoKnows,
        footer: l10n.sosTellNobody,
        children: [
          for (final one in others)
            FbRow(
              leading: _ResponseFace(one, family?.member(one.memberId)),
              title: format.isolate(one.name),
              value: sos.isRunning ? one.state.words(l10n) : null,
            ),
        ],
      ),
    );
  }
}

/// The way since the start with its times. Tapping one shows it on the map.
class _Way extends StatelessWidget {
  const _Way({required this.sos, required this.places, required this.onShow});

  final Sos sos;
  final List<Place> places;
  final ValueChanged<GeoPoint> onShow;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    return Padding(
      padding: const EdgeInsets.only(top: FbSpace.group),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 4),
            child: Semantics(
              header: true,
              child: Text(
                context.l10n.sosWayTitle,
                style: context.type.caption.tinted(context.colors.inkSoft),
              ),
            ),
          ),
          for (final stop in stopsOf(sos.track))
            FbTimeRow(
              time: format.clock(stop.time),
              title: whereIs(stop.at, format, places),
              onTap: () => onShow(stop.at),
            ),
        ],
      ),
    );
  }
}

/// "SOS bitti", for whoever looks after this person and knows that they are safe.
class _End extends ConsumerWidget {
  const _End(this.sos);

  final Sos sos;

  Future<void> _end(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final isSure = await confirmFb(
      context,
      title: l10n.sosEndAsk(name: context.format.isolate(sos.name)),
      message: l10n.sosEndBody,
      action: l10n.sosEndYes,
    );
    if (!isSure) return;
    try {
      await ref.read(sosAnswersProvider).end(sos);
    } on ApiError catch (error) {
      if (context.mounted) showFbToast(context, error.text(l10n));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: const EdgeInsets.fromLTRB(20, FbSpace.group, 20, 0),
    child: FbButton.outline(
      context.l10n.sosEndForThem,
      onPressed: () => unawaited(_end(context, ref)),
    ),
  );
}

/// The emergency number, with the position to read out.
class EmergencyCallRow extends ConsumerWidget {
  const EmergencyCallRow({this.at, this.time, super.key});

  final GeoPoint? at;

  /// When the person was there.
  final DateTime? time;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    final point = at == null ? null : coordinates(at!, format);
    final isOld =
        time != null &&
        format.now.difference(time!) > const Duration(minutes: 2);
    return FbRow(
      leading: SizedBox(
        width: 44,
        child: Icon(FbIcons.phone, color: context.colors.ink),
      ),
      title: l10n.sosCall,
      subtitle: point == null
          ? null
          : isOld
          ? l10n.sosLocationAt(when: format.ago(time!), at: point)
          : l10n.sosLocationToRead(at: point),
      trailing: Text(number, style: context.type.label.tabular),
      onTap: () => callEmergency(ref),
    );
  }
}

/// Two people may be in danger at the same moment. It opens the own page, where the
/// button has to be held, so a wrong tap alarms nobody. While the own SOS runs, the strip
/// under the clock leads there. A silent one changes nothing here: it would show.
class OwnHelpRow extends ConsumerWidget {
  const OwnHelpRow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(ownLoudSosProvider) != null ||
        !ref.watch(canCallForHelpProvider)) {
      return const SizedBox.shrink();
    }
    return FbRow(
      leading: SizedBox(
        width: 44,
        child: Icon(FbIcons.siren, color: context.colors.ink),
      ),
      title: context.l10n.sosMeToo,
      onTap: () => context.go(Links.emergency),
    );
  }
}
