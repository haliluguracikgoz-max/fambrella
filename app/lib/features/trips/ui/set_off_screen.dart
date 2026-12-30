import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/features/trips/data/setting_off.dart';
import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/ui/seen_by.dart';
import 'package:fambrella/features/trips/ui/trip_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// "Nereye?" Where to and who may see it, both chosen already like the last time, so that
/// setting off takes one tap here.
class SetOffScreen extends ConsumerStatefulWidget {
  const SetOffScreen({this.placeId, super.key});

  /// Chosen on the page before.
  final String? placeId;

  @override
  ConsumerState<SetOffScreen> createState() => _SetOffScreenState();
}

class _SetOffScreenState extends ConsumerState<SetOffScreen> with FbSending {
  /// Null until somebody has touched it here.
  Destination? _to;
  Set<String>? _followers;

  /// Set by hand. Otherwise what we reckon stands beside the place.
  DateTime? _dueAt;

  /// Made here, so that pressing again is safe when only the answer was lost.
  final _id = const Uuid().v4();

  void _choose(Destination to) => setState(() {
    if (_to != to) _dueAt = null;
    _to = to;
    problem = null;
  });

  Future<void> _chooseOnMap() async {
    final at = await context.push<GeoPoint>(Links.pointOnMap);
    if (at != null && mounted) _choose(ToPoint(at));
  }

  Future<void> _chooseTime(Destination to, DateTime? etaAt) async {
    final l10n = context.l10n;
    final shown =
        _dueAt ?? etaAt ?? clock.now().add(const Duration(minutes: 30));
    final time = await showFbTimePicker(
      context,
      initial: TimeOfDay.fromDateTime(shown.toLocal()),
      title: l10n.tripsWhenThere,
    );
    if (time == null || !mounted) return;
    final now = clock.now();
    final at = nextTime(time, now);
    if (at.difference(now) > longestTrip) {
      showFbToast(context, l10n.tripsTooLong(hours: longestTrip.inHours));
      return;
    }
    setState(() {
      _to = to;
      _dueAt = at;
    });
  }

  /// The phone may say exactly where it is. With the approximate position alone nobody
  /// would notice that I have arrived.
  Future<bool> _mayBeLocated() async {
    var may = false;
    await quietly(() async {
      final guards = await ref.read(fbCoreProvider).protection();
      may = guards[Guard.location] == GuardState.ok;
    });
    return may;
  }

  /// Whoever lets others see them must be visible: asks for what is missing on this
  /// phone, once. [problem] is why it sends nothing.
  Future<bool> _canBeSeen(SendingProblem? problem) async {
    if (problem == SendingProblem.protection) {
      await context.push<void>(Links.protection);
      if (!mounted) return false;
      if (ref.read(sendingProblemProvider) == null) return true;
    } else {
      if (problem == null && await _mayBeLocated()) return true;
      if (!mounted || !context.isInFront) return false;
      await context.push<bool>(Links.locationDisclosure);
      if (await _mayBeLocated()) return true;
    }
    if (mounted) setState(() => this.problem = context.l10n.tripsNotVisible);
    return false;
  }

  Future<void> _setOff(
    Destination to,
    Set<String> followers,
    SendingProblem? missing,
  ) async {
    if (!await _canBeSeen(missing) || !mounted) return;
    var id = _id;
    var isAnother = false;
    final isRunning = await send(() async {
      try {
        await ref
            .read(apiProvider)
            .sendNow(
              'POST',
              '${ref.read(familyPathProvider)}/trips',
              body: {
                'id': id,
                'dest': to.json,
                'followerIds': [...followers],
                if (_dueAt case final dueAt? when dueAt.isAfter(clock.now()))
                  'dueAt': timeToJson(dueAt),
              },
            );
      } on ApiError catch (error) {
        // Begun on another phone.
        final other = error.details['tripId'];
        if (error.code != ApiErrorCode.conflict || other is! String) rethrow;
        id = other;
        isAnother = true;
      }
    });
    if (!isRunning || !mounted) return;
    if (isAnother) showFbToast(context, context.l10n.tripsAlready);
    whenInFront(context, () => context.pushReplacement(Links.trip(id)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final running = ref.watch(myTripProvider);
    // One trip at a time. While the answer to this one is on its way, the page stays.
    if (running != null && !isSending) return TripScreen(id: running.id);

    // Watched, because the phone needs a moment to say it.
    final missing = ref.watch(sendingProblemProvider);
    final places = ref.watch(placesProvider);
    final trips = family == null
        ? null
        : ref.watch(myTripsProvider(family.myId)).valueOrNull?.value;
    final hereId = family?.me.presence?.place?.id;
    final offered = [
      for (final place in places.valueOrNull?.value ?? const <Place>[])
        if (place.id != hereId) place,
    ];
    final others = [
      for (final member in family?.others ?? const <Member>[])
        // They would see nothing, and I would rely on them.
        if (!(member.presence?.isOff ?? false)) member,
    ];
    final habit = Habit.from(
      trips ?? const [],
      now: clock.now(),
      offered: {for (final place in offered) place.id},
      others: others,
      closeContactIds: family?.me.closeContactIds ?? const [],
    );
    final wanted = widget.placeId ?? habit.placeId;
    final to =
        _to ??
        (offered.any((place) => place.id == wanted) ? ToPlace(wanted!) : null);
    final followers = {
      for (final person in others)
        if ((_followers ?? habit.followerIds).contains(person.id)) person.id,
    };

    return FbPage(
      title: l10n.tripsWhereTo,
      bottom: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.x2,
        children: [
          if (problem case final problem?) FbProblem(problem),
          FbButton(
            l10n.tripsSetOff,
            busy: isSending,
            onPressed: to == null || followers.isEmpty
                ? null
                : () => unawaited(_setOff(to, followers, missing)),
          ),
        ],
      ),
      body: FbData(
        value: places,
        onRetry: ref.read(placesProvider.notifier).refresh,
        builder: (context, all) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Goals(
              offered: habit.sort(
                context.format.placesInOrder(offered),
                first: wanted,
              ),
              all: all,
              chosen: to,
              dueAt: _dueAt,
              onChosen: _choose,
              onMap: _chooseOnMap,
              onTime: _chooseTime,
            ),
            const SizedBox(height: 28),
            Padding(
              padding: FbSpace.page,
              child: Semantics(
                header: true,
                child: Text(l10n.tripsWhoSees, style: context.type.heading),
              ),
            ),
            const SizedBox(height: FbSpace.item),
            if (others.isEmpty)
              FbRow(
                icon: FbIcons.plus,
                title: l10n.tripsNobodyYet,
                onTap: () => unawaited(context.push(Links.inviteSomebody)),
              )
            else ...[
              SeenByPicker(
                people: others,
                first: habit.followerIds,
                chosen: followers,
                onChanged: (ids) => setState(() {
                  _followers = ids;
                  problem = null;
                }),
              ),
              const SizedBox(height: FbSpace.item),
              Padding(
                padding: FbSpace.page,
                child: Text(
                  l10n.tripsUntilThere,
                  style: context.type.caption.tinted(context.colors.inkSoft),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The places of the family without the one where I am, and the map for everywhere else.
class _Goals extends StatelessWidget {
  const _Goals({
    required this.offered,
    required this.all,
    required this.chosen,
    required this.dueAt,
    required this.onChosen,
    required this.onMap,
    required this.onTime,
  });

  final List<Place> offered;
  final List<Place> all;
  final Destination? chosen;
  final DateTime? dueAt;
  final ValueChanged<Destination> onChosen;
  final VoidCallback onMap;
  final void Function(Destination to, DateTime? etaAt) onTime;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    Widget? timeOf(Destination to) => to == chosen
        ? _Arrival(to: to, dueAt: dueAt, onTap: (etaAt) => onTime(to, etaAt))
        : null;
    return FbGroup.people(
      children: [
        for (final place in offered)
          _row(
            context,
            icon: place.kind.icon,
            name: format.place(place.name, place.kind),
            isLit: chosen == ToPlace(place.id),
            time: timeOf(ToPlace(place.id)),
            onTap: () => onChosen(ToPlace(place.id)),
          ),
        switch (chosen) {
          final ToPoint to => _row(
            context,
            icon: PlaceKind.other.icon,
            name: format.fromHome(to.at, all) ?? context.l10n.tripsPoint,
            isLit: true,
            time: timeOf(to),
            onTap: onMap,
          ),
          _ => _row(
            context,
            icon: FbIcons.mapTrifold,
            name: context.l10n.tripsOnMap,
            isLit: false,
            onTap: onMap,
          ),
        },
      ],
    );
  }

  Widget _row(
    BuildContext context, {
    required IconData icon,
    required String name,
    required bool isLit,
    required VoidCallback onTap,
    Widget? time,
  }) {
    // Beside a time in large letters there is no room left for the name.
    final isBelow = context.textScale > 1.15;
    final row = Semantics(
      selected: isLit,
      child: PlaceRow(
        icon: icon,
        name: name,
        isLit: isLit,
        trailing: isBelow ? null : time,
        onTap: onTap,
      ),
    );
    if (time == null || !isBelow) return row;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        row,
        Padding(
          padding: const EdgeInsetsDirectional.only(
            start: 76,
            end: FbSpace.margin,
            bottom: FbSpace.item,
          ),
          child: time,
        ),
      ],
    );
  }
}

/// "18:55 gibi": when I would be there. A tap sets another time.
class _Arrival extends ConsumerWidget {
  const _Arrival({required this.to, required this.dueAt, required this.onTap});

  final Destination to;
  final DateTime? dueAt;
  final ValueChanged<DateTime?> onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final format = context.format;
    final reckoned = ref.watch(arrivalProvider(to));
    final etaAt = reckoned.valueOrNull;
    // The place for it stays empty for the moment it takes to reckon.
    if (dueAt == null && etaAt == null && reckoned.isLoading) {
      return const SizedBox.shrink();
    }
    final label = switch ((dueAt, etaAt)) {
      (final dueAt?, _) => format.clock(dueAt),
      (_, final etaAt?) => l10n.tripsAround(time: format.clock(etaAt)),
      _ => l10n.tripsSetTime,
    };
    return Semantics(
      container: true,
      hint: l10n.tripsWhenThere,
      child: FbButton.outline(
        label,
        dense: true,
        expand: false,
        onPressed: () => onTap(etaAt),
      ),
    );
  }
}
