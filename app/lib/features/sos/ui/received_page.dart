import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/features/sos/data/sos.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';
import 'package:fambrella/features/sos/ui/received_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Somebody in the family needs help. It looks like home, because everybody knows home:
/// the panel of the person is red, the map shows where they are and how they got there,
/// and the sheet says what to do.
class ReceivedPage extends ConsumerStatefulWidget {
  const ReceivedPage({required this.id, super.key});

  final String id;

  @override
  ConsumerState<ReceivedPage> createState() => _ReceivedPageState();
}

class _ReceivedPageState extends ConsumerState<ReceivedPage> {
  final _map = FbMapController();
  final _sheet = DraggableScrollableController();

  /// The live connection tells every change at once. In an emergency nothing depends on
  /// one way alone.
  late final Timer _again;

  /// The map stays with the person until somebody moves it.
  bool _follows = true;
  final _seen = <String>{};

  @override
  void initState() {
    super.initState();
    _again = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_sos?.isRunning ?? true) {
        unawaited(ref.read(sosProvider(widget.id).notifier).refresh());
      }
    });
  }

  @override
  void didUpdateWidget(ReceivedPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.id == widget.id) return;
    _follows = true;
    _lookAt(_sos?.at);
  }

  @override
  void dispose() {
    _again.cancel();
    _sheet.dispose();
    super.dispose();
  }

  /// The page is there as soon as the list of all emergencies is, without the way.
  Sos? get _sos {
    final answer = ref.read(sosProvider(widget.id));
    if (answer.valueOrNull case final cached? when !answer.hasError) {
      return cached.value;
    }
    final open = ref.read(openSosProvider).valueOrNull?.value;
    return open?.firstWhereOrNull((sos) => sos.id == widget.id);
  }

  void _lookAt(GeoPoint? at, {double zoom = 15}) {
    if (at != null) _map.move(MapAt(at, zoom: zoom));
  }

  /// Says once that this person has it on screen. Those in danger see it.
  void _tellSeen(Sos sos, String? myId) {
    if (!sos.isRunning || myId == null || myId == sos.memberId) return;
    if (sos.responseOf(myId)?.seenAt != null || !_seen.add(sos.id)) return;
    unawaited(Future.microtask(() => ref.read(sosAnswersProvider).seen(sos)));
  }

  /// A panel of the umbrella: another emergency opens, somebody else is shown on the map
  /// together with the person in danger.
  void _select(String memberId, Sos? sos, List<Sos> others) {
    final other = others.firstWhereOrNull((sos) => sos.memberId == memberId);
    if (other != null) {
      if (other.id != widget.id) context.replace(Links.sos(other.id));
      return;
    }
    if (memberId == sos?.memberId) {
      _follows = true;
      _lookAt(sos?.at);
      return;
    }
    final at = ref.read(locationsProvider).valueOrNull?.value[memberId]?.at;
    if (at == null) return;
    _follows = false;
    _map.move(MapFit([at, ?sos?.at]));
  }

  /// Shows a moment of the way.
  void _show(GeoPoint at) {
    _follows = false;
    _lookAt(at, zoom: 16);
    if (_sheet.isAttached) {
      unawaited(
        _sheet.animateTo(
          _startSize(context),
          duration: context.reduceMotion
              ? const Duration(milliseconds: 1)
              : FbMotion.fast,
          curve: FbMotion.ease,
        ),
      );
    }
  }

  /// The sheet starts so high that both answers and the emergency number are visible.
  double _startSize(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final bottom = MediaQuery.paddingOf(context).bottom;
    final wanted = 342 * (0.4 + 0.6 * context.textScale) + 16 + bottom;
    return (wanted / (size.height - FbCanopy.heightOf(context))).clamp(
      0.3,
      0.87,
    );
  }

  @override
  Widget build(BuildContext context) {
    final answer = ref.watch(sosProvider(widget.id));
    ref.listen(sosProvider(widget.id), (_, _) {
      if (_follows) _lookAt(_sos?.at);
    });
    final others = ref.watch(othersInDangerProvider);
    final sos = _sos;
    final family = ref.watch(familyNowProvider);
    final myId = sos == null
        ? null
        : ref.watch(myMembershipsProvider)[sos.familyId];
    if (sos != null) _tellSeen(sos, myId);

    final canopy = FbCanopy.heightOf(context);
    final height = MediaQuery.sizeOf(context).height;
    final start = _startSize(context);
    final locations =
        ref.watch(locationsProvider).valueOrNull?.value ?? const Locations();

    return Scaffold(
      backgroundColor: context.colors.ground,
      body: AnnotatedRegion(
        value: fbSystemBars(context, darkBehind: true),
        child: Stack(
          children: [
            Positioned.fill(
              child: FbMap(
                controller: _map,
                camera: switch (sos?.at) {
                  final at? => MapAt(at),
                  // Far out instead of in a wrong city.
                  null => const MapAt(GeoPoint(41, 29), zoom: 4),
                },
                padding: EdgeInsets.only(
                  top: canopy + 24,
                  bottom: (height - canopy) * start,
                ),
                onMovedByHand: () => _follows = false,
                items: [if (sos != null) ..._onTheMap(sos, family, locations)],
              ),
            ),
            Positioned.fill(
              top: canopy,
              child: FbMapSheet(
                controller: _sheet,
                sizes: [if (start > 0.4) 0.26, start, 0.94],
                initial: start,
                slivers: [
                  SliverToBoxAdapter(
                    child: sos == null
                        ? _Nothing(answer: answer, id: widget.id)
                        : ReceivedSheet(
                            sos: sos,
                            myId: myId,
                            family: family?.id == sos.familyId ? family : null,
                            // What was saved on the phone may be old.
                            savedAt: switch (answer.valueOrNull) {
                              final cached? when cached.isOffline => cached.at,
                              _ => null,
                            },
                            onShow: _show,
                          ),
                  ),
                ],
              ),
            ),
            Align(
              alignment: Alignment.topCenter,
              child: FbCanopy(
                selectedId: sos?.memberId,
                onSelected: (id) => _select(id, sos, others),
                people: _umbrella(sos, family, others, myId),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Everybody in their usual order: who is in danger, who is coming, who has seen it.
  /// During a silent SOS only those who may know of it, because everybody who sees this
  /// page has to know who they are.
  List<FbCanopyPerson> _umbrella(
    Sos? sos,
    FamilyState? family,
    List<Sos> others,
    String? myId,
  ) {
    final danger = {
      for (final one in [...others, ?sos]) one.memberId: one,
    };
    FbCanopyPerson inDanger(Sos sos) => FbCanopyPerson(
      id: sos.memberId,
      name: sos.firstName,
      colorIndex: sos.colorIndex,
      photoUrl: sos.photoUrl,
      state: sos.isRunning ? FbPersonState.sos : FbPersonState.ok,
    );
    FbPersonState stateOf(String id) {
      final state = sos?.responseOf(id)?.state;
      return state == FbPersonState.coming || state == FbPersonState.seen
          ? state!
          : FbPersonState.ok;
    }

    FbCanopyPerson of(Member member) => switch (danger[member.id]) {
      final sos? => inDanger(sos),
      null => FbCanopyPerson(
        id: member.id,
        name: member.firstName,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        state: stateOf(member.id),
      ),
    };

    final isSecret = sos?.isSilent ?? false;
    final isHere = sos == null || sos.familyId == family?.id;
    final people = [
      if (isHere)
        for (final member in [...?family?.others, ?family?.me])
          if (!isSecret ||
              member.id == sos?.memberId ||
              member.id == myId ||
              sos?.responseOf(member.id) != null)
            of(member),
    ];
    final ids = {for (final person in people) person.id};
    return [
      ...people,
      // Another family, or somebody who has left this one.
      for (final other in danger.values)
        if (ids.add(other.memberId)) inDanger(other),
      for (final (i, one) in [...?sos?.responses].indexed)
        if (ids.add(one.memberId))
          FbCanopyPerson(
            id: one.memberId,
            name: one.firstName,
            colorIndex: sos!.colorIndex + 1 + i,
            state: stateOf(one.memberId),
          ),
    ];
  }

  List<MapItem> _onTheMap(Sos sos, FamilyState? family, Locations locations) =>
      [
        if (sos.track.length > 1)
          MapLine(
            id: 'sos-way',
            points: [for (final point in sos.track) point.at],
            // Red is only for what is going on.
            tone: sos.isRunning ? MapTone.sos : MapTone.ink,
          ),
        for (final one in sos.responses)
          if (sos.isRunning && one.state == FbPersonState.coming)
            if ((family?.member(one.memberId), locations[one.memberId]) case (
              final member?,
              final place?,
            ) when !place.approximate)
              MapPerson(
                id: 'person-${member.id}',
                at: place.at,
                name: member.firstName,
                colorIndex: member.colorIndex,
                photoUrl: member.photoUrl,
                state: FbPersonState.coming,
              ),
        if (sos.at case final at?)
          MapPerson(
            id: 'person-${sos.memberId}',
            at: at,
            name: sos.firstName,
            colorIndex: sos.colorIndex,
            photoUrl: sos.photoUrl,
            state: sos.isRunning ? FbPersonState.sos : FbPersonState.ok,
            accuracyM: sos.point!.accuracy,
            onTap: () => _show(at),
          ),
      ];
}

/// Loading, not reachable, or not there: still with the one number that always helps.
class _Nothing extends ConsumerWidget {
  const _Nothing({required this.answer, required this.id});

  final AsyncValue<Cached<Sos>> answer;
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isGone = switch (answer.error) {
      final ApiError error => error.isGone,
      _ => false,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FbTitleAbove(
          isThere: false,
          child: FbData(
            value: answer,
            onRetry: ref.read(sosProvider(id).notifier).refresh,
            skeleton: const FbSkeletonRows(count: 3),
            gone: FbGone(
              action: FbButton.outline(
                context.l10n.coreClose,
                expand: false,
                onPressed: () => fbGoBack(context),
              ),
            ),
            builder: (_, _) => const SizedBox.shrink(),
          ),
        ),
        if (!isGone) ...const [EmergencyCallRow(), OwnHelpRow()],
      ],
    );
  }
}
