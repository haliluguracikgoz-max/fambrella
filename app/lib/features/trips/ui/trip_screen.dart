import 'dart:async';

import 'package:fambrella/features/trips/data/trip.dart';
import 'package:fambrella/features/trips/ui/follow_sheet.dart';
import 'package:fambrella/features/trips/ui/trip_card.dart';
import 'package:fambrella/features/trips/ui/trip_map.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// One trip on the map: my own, or that of somebody who lets me see it.
class TripScreen extends ConsumerWidget {
  const TripScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final trip = ref.watch(tripProvider(id));
    final family = ref.watch(familyNowProvider);
    final shown = trip.hasError ? null : trip.valueOrNull?.value;
    final traveller = shown == null ? null : family?.member(shown.memberId);
    if (shown != null && family != null && traveller != null) {
      return _TripPage(trip: shown, traveller: traveller, family: family);
    }
    return FbPage(
      body: FbData(
        value: trip,
        onRetry: ref.read(tripProvider(id).notifier).refresh,
        // They are not in the family any more.
        builder: (_, _) => const FbGone(),
      ),
    );
  }
}

class _TripPage extends ConsumerStatefulWidget {
  const _TripPage({
    required this.trip,
    required this.traveller,
    required this.family,
  });

  final Trip trip;
  final Member traveller;
  final FamilyState family;

  @override
  ConsumerState<_TripPage> createState() => _TripPageState();
}

class _TripPageState extends ConsumerState<_TripPage> {
  final _map = FbMapController();

  /// Whoever has moved the map themselves wants to look there.
  bool _isMine = false;

  /// What the map was last made to show.
  List<GeoPoint> _shown = const [];

  /// Nobody tells this phone where it is itself, so it asks.
  Timer? _again;

  /// What came in since the way was fetched.
  final List<WayPoint> _since = [];

  Trip get _trip => widget.trip;
  bool get _isMe => widget.family.isMe(widget.traveller);

  @override
  void initState() {
    super.initState();
    if (_isMe) {
      _again = Timer.periodic(const Duration(seconds: 30), (_) {
        if (!_trip.isRunning || !(ModalRoute.isCurrentOf(context) ?? true)) {
          return;
        }
        unawaited(ref.read(wayProvider(_trip.id).notifier).refresh());
      });
    }
  }

  @override
  void dispose() {
    _again?.cancel();
    _map.dispose();
    super.dispose();
  }

  void _follow(MemberLocation? location) {
    if (location == null || location.approximate || !_trip.isRunning) return;
    if (_since.isNotEmpty && !location.point.at.isAfter(_since.last.at)) return;
    setState(() => _since.add((at: location.point.at, point: location.at)));
  }

  @override
  Widget build(BuildContext context) {
    final traveller = widget.traveller;
    ref.listen(
      locationsProvider.select((all) => all.valueOrNull?.value[traveller.id]),
      (_, location) => _follow(location),
    );
    final way = withNewer(
      ref.watch(wayProvider(_trip.id)).valueOrNull?.value ?? const [],
      _since,
    );
    final known = ref.watch(locationsProvider).valueOrNull?.value[traveller.id];
    final last = way.lastOrNull;
    final (at, seenAt) = switch (known) {
      final known?
          when !known.approximate &&
              _trip.isRunning &&
              (last == null || known.point.at.isAfter(last.at)) =>
        (known.at, known.point.at),
      _ => (last?.point, last?.at),
    };
    final points = [_trip.goal.at, ?at, if (way.isNotEmpty) way.first.point];
    if (!_isMine && !listEquals(points, _shown)) {
      _shown = points;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _map.move(MapFit(points));
      });
    }

    final panel = FbMapPanel(
      children: [
        if (_isMe)
          MyTripCard(_trip)
        else
          FollowSheet(
            trip: _trip,
            traveller: traveller,
            family: widget.family,
            seenAt: seenAt,
          ),
      ],
    );
    return FbMapPage.panel(
      map: (padding) => FbMap(
        controller: _map,
        camera: MapFit(points),
        padding: padding,
        onMovedByHand: () => _isMine = true,
        items: tripOnMap(
          context,
          trip: _trip,
          way: [for (final spot in way) spot.point],
          at: at,
          traveller: traveller,
        ),
      ),
      panel: _isMe && askedOfMe(ref, _trip) != null
          ? SunTop(child: panel)
          : panel,
    );
  }
}
