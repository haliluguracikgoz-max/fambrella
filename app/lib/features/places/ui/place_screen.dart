import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/features/places/data/place_alerts.dart';
import 'package:fambrella/features/places/data/place_size.dart';
import 'package:fambrella/features/places/places_module.dart';
import 'package:fambrella/features/places/ui/alert_grid.dart';
import 'package:fambrella/features/places/ui/place_or_gone.dart';
import 'package:fambrella/features/places/ui/who_is_told.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

/// Who is there, and what do I want to hear about it.
class PlaceScreen extends StatelessWidget {
  const PlaceScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) =>
      PlaceOrGone(id: id, builder: _Place.new);
}

class _Place extends ConsumerStatefulWidget {
  const _Place(this.place);

  final Place place;

  @override
  ConsumerState<_Place> createState() => _PlaceState();
}

class _PlaceState extends ConsumerState<_Place> {
  final _map = FbMapController();
  final _sheet = DraggableScrollableController();
  final _header = GlobalKey();
  final _content = GlobalKey();

  /// Where the sheet can rest: pulled down to its title, as high as what it says, and
  /// further up only when there is more to read.
  List<double> _sizes = const [0.2, _most, _full];
  late SheetCover _cover = _newCover();

  static const _most = 0.64;
  static const _full = 0.92;

  Place get _place => widget.place;

  SheetCover _newCover() => SheetCover(_sheet, sizes: _sizes, most: _sizes[1]);

  @override
  void didUpdateWidget(_Place oldWidget) {
    super.didUpdateWidget(oldWidget);
    final before = oldWidget.place;
    if (before.at != _place.at || before.radiusM != _place.radiusM) {
      _map.move(_camera());
    }
  }

  @override
  void dispose() {
    _cover.dispose();
    _sheet.dispose();
    _map.dispose();
    super.dispose();
  }

  /// The ring in the middle of what the sheet leaves free, and all of it.
  MapCamera _camera() {
    final media = MediaQuery.of(context);
    final free =
        media.size.height * (1 - _sizes[1]) - media.padding.top - FbSize.touch;
    return MapAt(
      _place.at,
      zoom: PlaceSize.zoomFor(
        _place.radiusM,
        _place.at.lat,
        pixels: math.min(PlaceSize.radius, math.max(40, free / 2 - 12)),
      ),
    );
  }

  void _fitSheet() {
    final header = _header.currentContext?.size;
    final content = _content.currentContext?.size;
    if (header == null || content == null) return;
    final media = MediaQuery.of(context);
    // The handle above, the edge of the phone below.
    final around = 20 + media.padding.bottom + FbSpace.x4;
    final needed = (content.height + around) / media.size.height;
    final sizes = [
      math.min(0.5, (header.height + around) / media.size.height),
      math.min(needed, _most),
      if (needed > _most) _full,
    ];
    if (listEquals(sizes, _sizes)) return;
    setState(() {
      _sizes = sizes;
      _cover.dispose();
      _cover = _newCover();
    });
  }

  Future<void> _edit() async {
    final isGone = await context.push<bool>(editPlacePath(_place.id));
    if ((isGone ?? false) && mounted) fbGoBack(context);
  }

  @override
  Widget build(BuildContext context) {
    final family = ref.watch(familyNowProvider);
    final locations = ref.watch(locationsProvider).valueOrNull?.value;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _fitSheet();
    });
    // Whoever has not been heard of for a while is no longer there.
    return FbLiveBuilder(
      every: const Duration(minutes: 1),
      builder: (context) {
        final people = family?.peopleAt(_place.id) ?? const <Member>[];
        return FbMapPage(
          cover: _cover,
          trailing: family?.canEditPlaces ?? false
              ? FbIconButton.floating(
                  FbIcons.pencilSimple,
                  label: context.l10n.coreEdit,
                  onPressed: _edit,
                )
              : null,
          map: (padding) => FbMap(
            controller: _map,
            camera: _camera(),
            padding: padding,
            items: [
              MapPlace(
                id: 'place-${_place.id}',
                at: _place.at,
                name: context.format.place(_place.name, _place.kind),
                radiusM: _place.radiusM,
                icon: people.isEmpty ? _place.kind.icon : null,
              ),
              for (final member in people)
                if (locations?[member.id] case final location?)
                  MapPerson(
                    id: 'person-${member.id}',
                    at: location.at,
                    name: member.firstName,
                    colorIndex: member.colorIndex,
                    photoUrl: member.photoUrl,
                    state: member.avatarState,
                    onTap: () =>
                        unawaited(context.push(Links.member(member.id))),
                  ),
            ],
          ),
          sheet: FbMapSheet(
            controller: _sheet,
            sizes: _sizes,
            initial: _sizes[1],
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  key: _content,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _Header(_place, people, myId: family?.myId, key: _header),
                    const SizedBox(height: FbSpace.item),
                    _Alerts(_place.id),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _Header extends StatelessWidget {
  const _Header(this.place, this.people, {required this.myId, super.key});

  final Place place;

  /// Who is there. I come last.
  final List<Member> people;
  final String? myId;

  @override
  Widget build(BuildContext context) {
    final amHere = people.lastOrNull?.id == myId;
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FbTitle(context.format.place(place.name, place.kind)),
        Text(
          _whoIsHere(context.format, amHere: amHere),
          style: context.type.body.tinted(context.colors.inkSoft),
        ),
      ],
    );
    // Whoever is there already does not set off for it.
    final setOff = amHere
        ? null
        : FbButton.outline(
            context.l10n.placesSetOff,
            dense: true,
            expand: false,
            onPressed: () =>
                unawaited(context.push(Links.setOff(placeId: place.id))),
          );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
      child: context.textScale > 1.5
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: FbSpace.x2,
              children: [words, ?setOff],
            )
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: FbSpace.item,
              children: [
                Expanded(child: words),
                if (setOff != null)
                  Padding(
                    padding: const EdgeInsets.only(top: FbSpace.x1),
                    child: setOff,
                  ),
              ],
            ),
    );
  }

  String _whoIsHere(FbFormat format, {required bool amHere}) {
    final l10n = format.l10n;
    final others = [
      for (final member in people)
        if (member.id != myId) member.name,
    ];
    return switch ((others.length, amHere)) {
      (0, false) => l10n.placesNobodyHere,
      (0, true) => l10n.placesMeHere,
      (1, false) => l10n.placesOneHere(name: format.names(others)),
      (1, true) => l10n.placesMeAndOneHere(name: format.names(others)),
      (2, false) => l10n.placesTwoHere(names: format.names(others)),
      _ => l10n.placesManyHere(n: people.length),
    };
  }
}

class _Alerts extends ConsumerWidget {
  const _Alerts(this.placeId);

  final String placeId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final onTheirWay = ref.watch(placeWishesProvider(placeId));
    return FbData(
      value: ref.watch(placeAlertsProvider),
      onRetry: ref.read(placeAlertsProvider.notifier).refresh,
      builder: (context, alerts) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AlertGrid(
            placeId: placeId,
            wishes: onTheirWay ?? alerts.mine[placeId] ?? const {},
          ),
          WhoIsTold(alerts.aboutMe[placeId] ?? const {}),
        ],
      ),
    );
  }
}
