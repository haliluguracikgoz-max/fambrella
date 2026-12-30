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
  static const _middle = 0.49;

  /// Room below a message that a whole page needs and a sheet does not.
  static const _air = 48;

  /// Where the sheet can rest. The one in the middle is higher for a long message.
  late List<double> _sizes = _sizesWith(_middle);

  List<double> _sizesWith(double middle) => [
    0.28,
    middle,
    FbMapPage.highestSheet(context),
  ];

  double _headerHeight = 0;
  double _contentHeight = 0;

  final _map = FbMapController();
  final _sheet = DraggableScrollableController();
  late SheetCover _cover = _newCover();
  final _litRow = GlobalKey();

  /// Null is today, also after midnight.
  DateTime? _day;

  /// A moment of the stay that is lit. Null is the main one of the day.
  late DateTime? _litAt = widget.at;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _showAskedFor());
  }

  /// The window may be another one now, and with it what fits into the sheet.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    WidgetsBinding.instance.addPostFrameCallback((_) => _fitMessage());
  }

  /// The moment somebody came for may stand further down in the list.
  void _showAskedFor() {
    if (mounted && widget.at != null) unawaited(_uncoverMap(toLit: true));
  }

  @override
  void dispose() {
    _cover.dispose();
    _sheet.dispose();
    _map.dispose();
    super.dispose();
  }

  SheetCover _newCover() => SheetCover(_sheet, sizes: _sizes, most: _sizes[1]);

  DayOf get _shown => (memberId: widget.id, day: _day ?? ref.read(dayProvider));

  /// A message is read whole without pulling at the sheet. A list may run off the edge.
  void _fitMessage() {
    if (!mounted) return;
    final day = ref.read(historyProvider(_shown));
    final isMessage =
        day.hasError || (day.valueOrNull?.value.known.isEmpty ?? false);
    final needed =
        (_headerHeight +
            _contentHeight -
            _air +
            MediaQuery.paddingOf(context).bottom) /
        MediaQuery.sizeOf(context).height;
    final middle = isMessage ? needed.clamp(_middle, 0.75) : _middle;
    final before = _sizes[1];
    final highest = FbMapPage.highestSheet(context);
    if ((middle - before).abs() < 0.002 && highest == _sizes.last) return;
    final rested = (_sheet.size - before).abs() < 0.01;
    final old = _cover;
    setState(() {
      _sizes = _sizesWith(middle);
      _cover = _newCover();
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      // Until now the page has listened to it.
      old.dispose();
      if (mounted && rested) unawaited(_moveSheet(middle));
    });
  }

  Future<void> _moveSheet(double size) =>
      _sheet.animateTo(size, duration: _duration, curve: FbMotion.ease);

  Duration get _duration =>
      context.reduceMotion ? const Duration(milliseconds: 1) : FbMotion.fast;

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
    final duration = _duration;
    if (_sheet.size > _sizes[1]) await _moveSheet(_sizes[1]);
    if (!toLit) return;
    // Until then the key is at the row that was lit before.
    await WidgetsBinding.instance.endOfFrame;
    final row = _litRow.currentContext;
    if (row == null || !row.mounted) return;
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
      if (before?.valueOrNull != null) return;
      _showWhole(now.valueOrNull?.value);
      _showAskedFor();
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
        initial: _middle,
        header: FbMeasured(
          onHeight: (height) {
            _headerHeight = height;
            _fitMessage();
          },
          child: Padding(
            padding: const EdgeInsets.only(top: 4),
            child: DayChips(
              memberId: widget.id,
              chosen: day,
              onChosen: _choose,
            ),
          ),
        ),
        slivers: [
          SliverToBoxAdapter(
            child: FbMeasured(
              onHeight: (height) {
                _contentHeight = height;
                _fitMessage();
              },
              child: FbTitleAbove(
                isThere: false,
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
                        child: FbTitle(
                          context.format.dayTitle(
                            day,
                            member!,
                            isMe: family!.isMe(member),
                          ),
                        ),
                      ),
                      DayRows(day, lit: lit, litKey: _litRow, onTap: _touch),
                    ],
                  ),
                ),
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
  Widget build(BuildContext context) => const Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: EdgeInsetsDirectional.fromSTEB(20, 20, 20, 10),
        child: FbSkeletonPulse(
          child: FbSkeleton(width: 220, height: 22, radius: 11),
        ),
      ),
      DaySkeleton(),
    ],
  );
}
