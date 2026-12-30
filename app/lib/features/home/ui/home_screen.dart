import 'dart:async';

import 'package:fambrella/features/home/ui/home_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Aile": the map, the umbrella above it and the people below.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen>
    with SingleTickerProviderStateMixin {
  static const _sheetSizes = [0.24, 0.5, 0.92];

  /// The umbrella opens once, when the app starts.
  static bool _hasOpened = false;

  final _map = FbMapController();
  final _sheet = DraggableScrollableController();
  late final _cover = SheetCover(
    _sheet,
    sizes: _sheetSizes,
    most: _sheetSizes[1],
  )..value = _sheetSizes.first;
  late final _opening = AnimationController(
    vsync: this,
    duration: FbMotion.open,
    value: _hasOpened ? 1 : 0,
  );
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_hasOpened) return;
    _hasOpened = true;
    if (context.reduceMotion) {
      _opening.value = 1;
    } else {
      unawaited(_opening.forward());
    }
  }

  @override
  void dispose() {
    _opening.dispose();
    _cover.dispose();
    _sheet.dispose();
    super.dispose();
  }

  Locations get _locations =>
      ref.read(locationsProvider).valueOrNull?.value ?? const Locations();

  void _select(String? id) {
    final lit = id == ref.read(litMemberProvider) ? null : id;
    ref.read(litMemberProvider.notifier).light(lit);
    final at = _locations[lit ?? '']?.at;
    if (at != null) {
      _map.move(MapAt(at));
    } else if (lit == null) {
      _showEveryone();
    }
    if (!_sheet.isAttached) return;
    unawaited(
      _sheet.animateTo(
        lit == null ? _sheetSizes.first : _sheetSizes[1],
        duration: context.reduceMotion
            ? const Duration(milliseconds: 1)
            : FbMotion.fast,
        curve: FbMotion.ease,
      ),
    );
  }

  void _showEveryone() {
    final points = [for (final place in _locations.items.values) place.at];
    if (points.isNotEmpty) _map.move(MapFit(points));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final lit = ref.watch(litMemberProvider);
    final locations =
        ref.watch(locationsProvider).valueOrNull?.value ?? const Locations();
    // The first positions decide where the map looks, later ones do not move it.
    ref.listen(locationsProvider, (before, now) {
      if (before?.valueOrNull == null && lit == null) _showEveryone();
    });
    final words = ref.watch(wordsProvider);
    final canopy = FbCanopy.heightOf(context);
    final items = [
      for (final module in ref.watch(featureModulesProvider))
        ...?module.mapLayer?.call(context, ref),
      if (family != null) ..._people(family, locations, lit),
    ];

    return Scaffold(
      backgroundColor: context.colors.ground,
      body: AnnotatedRegion(
        value: fbSystemBars(context, darkBehind: true),
        child: Stack(
          children: [
            Positioned.fill(
              child: LayoutBuilder(
                builder: (_, space) => ValueListenableBuilder(
                  valueListenable: _cover,
                  builder: (_, cover, _) => FbMap(
                    controller: _map,
                    camera: _firstCamera(locations),
                    padding: EdgeInsets.only(
                      top: canopy + 24,
                      // The sheet has the room between the umbrella and the tabs.
                      bottom: (space.maxHeight - canopy) * cover,
                    ),
                    items: items,
                  ),
                ),
              ),
            ),
            PositionedDirectional(
              top: canopy + 8,
              start: 12,
              end: 12,
              child: const HomeBanners(),
            ),
            Positioned.fill(
              top: canopy,
              child: HomeSheet(
                controller: _sheet,
                sizes: _sheetSizes,
                selectedId: lit,
                onSelected: _select,
              ),
            ),
            Align(
              alignment: Alignment.topCenter,
              child: FbCanopy(
                opening: _opening,
                selectedId: lit,
                onSelected: _select,
                onInvite: family?.canManage ?? false
                    ? () => context.push(Links.inviteSomebody)
                    : null,
                people: [
                  for (final member in [...?family?.others, ?family?.me])
                    FbCanopyPerson(
                      id: member.id,
                      name: member.firstName,
                      colorIndex: member.colorIndex,
                      photoUrl: member.photoUrl,
                      state: locations.stateOf(member),
                      spoken: words(member, context.format).spoken(l10n),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Without any position the map starts far out instead of in a wrong city.
  static MapCamera _firstCamera(Locations locations) => locations.items.isEmpty
      ? const MapAt(GeoPoint(41, 29), zoom: 4)
      : MapFit([for (final place in locations.items.values) place.at]);

  List<MapPerson> _people(
    FamilyState family,
    Locations locations,
    String? lit,
  ) => [
    for (final member in family.active)
      if (locations[member.id] case final place?)
        MapPerson(
          id: 'person-${member.id}',
          at: place.at,
          name: member.firstName,
          colorIndex: member.colorIndex,
          photoUrl: member.photoUrl,
          state: member.avatarState,
          isLit: member.id == lit,
          approximateRadiusM: place.approximate ? place.radiusM : null,
          accuracyM: place.point.accuracy,
          onTap: () => _select(member.id),
        ),
  ];
}
