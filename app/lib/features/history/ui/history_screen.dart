import 'dart:async';

import 'package:fambrella/features/history/ui/day_chips.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A day of somebody, as a line on the map and as a list below it. One stay is lit in
/// both.
class HistoryScreen extends ConsumerStatefulWidget {
  const HistoryScreen({required this.id, this.at, super.key});

  final String id;

  /// A moment of the stay of today that is lit first.
  final DateTime? at;

  @override
  ConsumerState<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends ConsumerState<HistoryScreen> {
  static const _sizes = [0.28, 0.49, 0.92];

  final _map = FbMapController();
  final _sheet = DraggableScrollableController();
  late final _cover = SheetCover(_sheet, sizes: _sizes, most: _sizes[1]);
  final _litRow = GlobalKey();

  /// Null is today, also after midnight.
  DateTime? _day;

  /// A moment of the stay that is lit. Null is the main one of the day.
  late DateTime? _litAt = widget.at;

  @override
  void dispose() {
    _cover.dispose();
    _sheet.dispose();
    _map.dispose();
    super.dispose();
  }

  DayOf get _shown => (memberId: widget.id, day: _day ?? ref.read(dayProvider));

  void _showWhole(HistoryDay? day) {
    // A day without anything leaves the map where it is.
    if (day != null && day.known.isNotEmpty) _map.move(MapFit(day.everywhere));
  }

  void _choose(DateTime day) {
    setState(() {
      _day = day == ref.read(dayProvider) ? null : day;
      _litAt = null;
    });
    _showWhole(ref.read(historyProvider(_shown)).valueOrNull?.value);
  }

  void _touch(DayPart part) {
    final way = ref
        .read(historyProvider(_shown))
        .valueOrNull
        ?.value
        .along(part);
    switch (part) {
      case Stay(:final at):
        setState(() => _litAt = part.middle);
        _map.move(MapAt.person(at));
      case Move() when way != null && way.isNotEmpty:
        _map.move(MapFit(way));
      case Move() || Gap():
        return;
    }
    unawaited(_uncoverMap(toLit: part is Stay));
  }

  /// What was touched has to be in sight on the map, and what is lit in the list.
  Future<void> _uncoverMap({required bool toLit}) async {
    final duration = context.reduceMotion
        ? const Duration(milliseconds: 1)
        : FbMotion.fast;
    if (_sheet.size > _sizes[1]) {
      await _sheet.animateTo(
        _sizes[1],
        duration: duration,
        curve: FbMotion.ease,
      );
    }
    final row = _litRow.currentContext;
    if (!toLit || row == null || !row.mounted) return;
    await Scrollable.ensureVisible(
      row,
      alignment: 0.5,
      duration: duration,
      curve: FbMotion.ease,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final today = ref.watch(dayProvider);
    final day = _day ?? today;
    final of = (memberId: widget.id, day: day);
    final family = ref.watch(familyNowProvider);
    final member = family?.member(widget.id);
    final read = ref.watch(historyProvider(of));
    ref.listen(historyProvider(of), (before, now) {
      if (before?.valueOrNull == null) _showWhole(now.valueOrNull?.value);
    });
    final history = read.hasError ? null : read.valueOrNull?.value;
    final lit = history == null ? null : _litOf(history);

    return FbMapPage(
      cover: _cover,
      map: (padding) => FbMap(
        controller: _map,
        camera: _firstCamera(history),
        padding: padding,
        items: [
          if (history != null && member != null)
            ..._items(history, lit, member),
        ],
      ),
      sheet: FbMapSheet(
        controller: _sheet,
        sizes: _sizes,
        initial: _sizes[1],
        header: Padding(
          padding: const EdgeInsets.only(top: 4),
          child: DayChips(memberId: widget.id, chosen: day, onChosen: _choose),
        ),
        slivers: [
          SliverToBoxAdapter(
            child: FbData<HistoryDay>(
              value: member == null && !read.hasError
                  ? const AsyncLoading()
                  : read,
              onRetry: ref.read(historyProvider(of).notifier).refresh,
              skeleton: const _Skeleton(),
              isEmpty: (day) => day.known.isEmpty,
              empty: FbEmpty(
                picture: 'history',
                title: day == today
                    ? l10n.historyEmptyToday
                    : l10n.historyEmpty,
                body: l10n.historyEmptyBody,
              ),
              builder: (context, day) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 16, 20, 4),
                    child: Semantics(
                      header: true,
                      child: Text(
                        context.format.dayTitle(
                          day,
                          member!,
                          isMe: family!.isMe(member),
                        ),
                        style: context.type.title,
                      ),
                    ),
                  ),
                  DayRows(day, lit: lit, litKey: _litRow, onTap: _touch),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Stay? _litOf(HistoryDay day) => switch (_litAt) {
    final at? => day.stayAt(at) ?? day.mainStay,
    null => day.mainStay,
  };

  /// Until the day is there: where one would look for this person.
  MapCamera _firstCamera(HistoryDay? day) {
    if (day != null && day.known.isNotEmpty) return MapFit(day.everywhere);
    final at = ref.read(locationsProvider).valueOrNull?.value[widget.id]?.at;
    return at == null ? const MapAt.farOut() : MapAt(at, zoom: 12);
  }

  List<MapItem> _items(HistoryDay day, Stay? lit, Member member) => [
    for (final (i, way) in day.ways.indexed)
      if (way.points.isNotEmpty) ...[
        MapLine(id: 'way-$i', points: way.points),
        if (way.startsInDark) MapDot(id: 'start-$i', at: way.points.first),
        if (way.endsInDark) MapDot(id: 'end-$i', at: way.points.last),
      ],
    for (final (i, stay) in day.places.indexed)
      if (lit == null || !stay.isWhere(lit))
        MapPlace(
          id: 'stay-$i',
          at: stay.at,
          name: stay.place?.name ?? context.l10n.historyUnnamed,
          icon: (stay.place?.kind ?? PlaceKind.other).icon,
          onTap: () => _touch(stay),
        ),
    if (lit != null)
      MapPerson(
        id: 'person',
        at: lit.at,
        name: member.firstName,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        isLit: true,
      ),
  ];
}

/// A title and rows with a time in front.
class _Skeleton extends StatelessWidget {
  const _Skeleton();

  @override
  Widget build(BuildContext context) => FbSkeletonPulse(
    child: Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(20, 20, 20, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const FbSkeleton(width: 220, height: 22, radius: 11),
          const SizedBox(height: 10),
          for (final width in const [44.0, 148.0, 72.0, 160.0, 96.0])
            SizedBox(
              height: 48,
              child: Row(
                children: [
                  const FbSkeleton(width: 40),
                  const SizedBox(width: 16),
                  FbSkeleton(width: width),
                ],
              ),
            ),
        ],
      ),
    ),
  );
}
