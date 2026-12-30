import 'dart:async';

import 'package:fambrella/features/home/data/family_view.dart';
import 'package:fambrella/features/home/ui/home_canopy.dart';
import 'package:fambrella/features/home/ui/home_panels.dart';
import 'package:fambrella/features/home/ui/home_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Aile": the map, the umbrella above it and the people below. Somebody is lit, or
/// everybody is shown.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen>
    with SingleTickerProviderStateMixin {
  /// The umbrella opens once, when the app starts.
  static bool _hasOpened = false;

  final _map = FbMapController();
  late final AnimationController _opening;

  /// Later the map only moves through [_map].
  late final MapCamera _atFirst = _camera();

  /// How much of the map the sheet covers.
  double _cover = 0;

  /// How high the banners below the umbrella are.
  double _banners = 0;

  /// The sheet stands right below the umbrella. A finger or a screen reader then finds
  /// nothing on the map.
  bool _isHidden = false;

  /// Somebody else is lit, and the map looks there as soon as the sheet sets out.
  bool _isLookingAway = false;

  /// What the sheet speaks of.
  Object? _about;

  /// A finger has moved the map. Until somebody asks for it, it stays there.
  bool _isByHand = false;

  bool _hasFailed = false;

  /// Where the family was when the map last moved for everybody.
  List<GeoPoint> _shown = const [];

  /// The family whose phones are asked for fresh positions.
  String? _watched;
  late final _live = ref.read(liveProvider);

  @override
  void initState() {
    super.initState();
    // After the first minutes of somebody new it hangs there already.
    final isOpen = _hasOpened || FbUmbrella.isOpen;
    _opening = AnimationController(
      vsync: this,
      duration: FbMotion.open,
      value: isOpen ? 1 : 0,
    );
    _map.hasFailed.addListener(_onFailed);
  }

  /// The map may find out while the page is being built.
  void _onFailed() => scheduleMicrotask(() {
    if (mounted) setState(() => _hasFailed = _map.hasFailed.value);
  });

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _hasOpened = true;
    if (!_opening.isDismissed) return;
    if (context.reduceMotion) {
      _opening.value = 1;
    } else {
      unawaited(_opening.forward());
    }
  }

  @override
  void dispose() {
    _watch(null);
    _opening.dispose();
    _map.dispose();
    super.dispose();
  }

  /// Only while somebody can see the map.
  void _watch(String? familyId) {
    if (familyId == _watched) return;
    if (_watched case final before?) _live.watchFamily(before, on: false);
    _watched = familyId;
    if (familyId != null) _live.watchFamily(familyId, on: true);
  }

  void _light(String? id) => ref.read(litMemberProvider.notifier).light(id);

  // Where the map looks

  Locations get _locations =>
      ref.read(locationsProvider).valueOrNull?.value ?? const Locations();

  bool get _isOff => ref.read(protectionPausedProvider).valueOrNull ?? false;

  /// Everybody the map of the family shows, by member id.
  Map<String, MapPerson> _everybody() {
    final family = ref.read(familyNowProvider);
    if (family == null) return const {};
    return {
      for (final person in _people(family, _locations, null, isOff: _isOff))
        if (!person.isFarAway) person.id: person,
    };
  }

  List<GeoPoint> _spread() => [
    for (final person in _everybody().values) ...person.extent,
  ];

  /// Who stands out on the map. As long as nobody else has joined, that is me.
  String? _shining(FamilyState? family) {
    if (family == null) return null;
    final lit = ref.read(litMemberProvider);
    if (lit != null) return family.member(lit)?.isActive ?? false ? lit : null;
    return family.others.isEmpty && !_isOff ? family.myId : null;
  }

  MapCamera _camera() {
    final shining = _shining(ref.read(familyNowProvider));
    if (_locations[shining ?? ''] case final location?) {
      return location.approximate
          ? MapFit(_marker(location).extent)
          : MapAt.person(location.at);
    }
    _shown = _spread();
    return _shown.isEmpty ? const MapAt.farOut() : MapFit(_shown);
  }

  void _look({bool animate = true}) {
    if (!mounted) return;
    if (_isByHand) setState(() => _isByHand = false);
    _map.move(_camera(), animate: animate);
  }

  /// People have moved.
  void _follow(Locations? before, Locations now) {
    if (_isByHand || _isLookingAway) return;
    final shining = _shining(ref.read(familyNowProvider));
    final location = now[shining ?? ''];
    if (location != null) {
      final last = before?[location.memberId];
      final isSame =
          last?.at == location.at && last?.radiusM == location.radiusM;
      if (!isSame) _look(animate: before != null);
    } else if (before?[shining ?? ''] != null) {
      _look();
    } else if (needsNewLook(_shown, _spread())) {
      _look(animate: _shown.isNotEmpty);
    }
  }

  void _onCover(double height, {required bool hidesMap}) {
    if (height != _cover || hidesMap != _isHidden) {
      setState(() {
        _cover = height;
        _isHidden = hidesMap;
      });
    }
    if (_isLookingAway) _lookAfterFrame();
  }

  void _lookAfterFrame() {
    _isLookingAway = false;
    // The map has to know first how much of it is free.
    WidgetsBinding.instance
      ..addPostFrameCallback((_) => _look())
      ..scheduleFrame();
  }

  // Who is lit

  /// An address may name somebody this phone does not know, or not any more. What it
  /// knows of the family can be older than the address.
  String? _sought;

  Future<void> _lookFor(String id) async {
    if (_sought == id) return;
    _sought = id;
    await ref.read(familyProvider.notifier).refresh();
    _sought = null;
    if (!mounted || ref.read(litMemberProvider) != id) return;
    final member = ref.read(familyNowProvider)?.member(id);
    if (member?.isActive ?? false) return;
    _light(null);
    if (member != null) {
      whenInFront(context, () => unawaited(context.push(Links.family)));
    } else if (ref.read(familyProvider).valueOrNull?.problem == null) {
      showFbToast(context, context.l10n.homeGone);
    }
  }

  void _select(FamilyState family, String id) {
    if (family.member(id)?.isActive ?? false) {
      _light(id == ref.read(litMemberProvider) ? null : id);
    } else {
      unawaited(context.push<void>(Links.family));
    }
  }

  @override
  Widget build(BuildContext context) {
    final family = ref.watch(familyNowProvider);
    final lit = ref.watch(litMemberProvider);
    final member = lit == null ? null : family?.member(lit);
    final isLit = member?.isActive ?? false;
    final isOff = ref.watch(protectionPausedProvider).valueOrNull ?? false;
    final locations =
        ref.watch(locationsProvider).valueOrNull?.value ?? const Locations();
    ref
      ..listen(litMemberProvider, (_, _) => _isLookingAway = true)
      ..listen(locationsProvider, (before, now) {
        final places = now.valueOrNull?.value;
        if (places != null) _follow(before?.valueOrNull?.value, places);
      })
      ..listen(familyNowProvider, (before, now) {
        // Without the family nobody can say who is on the map.
        if (before == null && now != null) _follow(null, _locations);
      });
    if (family != null && lit != null && !isLit) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_lookFor(lit));
      });
    }
    _watch(TickerMode.valuesOf(context).enabled ? family?.id : null);

    final hasMap = !_hasFailed;
    final panel = family == null
        ? familyPanel(ref)
        : _panel(family, isLit ? member : null, isOff: isOff, hasMap: hasMap);
    // Without anything new to say the sheet does not set out.
    if (_isLookingAway && panel.about == _about) _lookAfterFrame();
    _about = panel.about;

    final umbrella = isOff
        ? HomeUmbrella.rolledUp
        : family != null && family.others.isEmpty
        ? HomeUmbrella.alone
        : HomeUmbrella.family;
    final roof = umbrella.heightOf(context);
    final strips = _banners == 0 ? 0.0 : 8 + _banners;

    return PopScope(
      canPop: lit == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _light(null);
      },
      child: Scaffold(
        backgroundColor: context.colors.ground,
        body: AnnotatedRegion(
          value: fbSystemBars(context, darkBehind: true),
          child: Stack(
            fit: StackFit.expand,
            children: [
              IgnorePointer(
                ignoring: _isHidden,
                child: FbMap(
                  controller: _map,
                  camera: _atFirst,
                  padding: EdgeInsets.only(top: roof + strips, bottom: _cover),
                  onMovedByHand: () {
                    if (!_isByHand) setState(() => _isByHand = true);
                  },
                  items: [
                    for (final module in ref.watch(featureModulesProvider))
                      ...?module.mapLayer?.call(context, ref),
                    if (family != null)
                      ..._people(
                        family,
                        locations,
                        _shining(family),
                        isOff: isOff,
                      ),
                  ],
                ),
              ),
              PositionedDirectional(
                top: roof + 8,
                start: 12,
                end: 12,
                child: HomeBanners(
                  onHeight: (height) {
                    if (mounted) setState(() => _banners = height);
                  },
                ),
              ),
              HomeSheet(
                panel: panel,
                roof: roof,
                strips: strips,
                onCover: _onCover,
                // Without a map, and for whoever hears the screen instead of seeing it,
                // the list says everything.
                isTall: !hasMap || MediaQuery.accessibleNavigationOf(context),
                above: _isByHand && hasMap
                    ? FbIconButton.floating(
                        FbIcons.crosshair,
                        label: context.l10n.homeCentre,
                        onPressed: _look,
                      )
                    : null,
              ),
              Align(
                alignment: Alignment.topCenter,
                child: HomeCanopy(
                  umbrella: umbrella,
                  family: family,
                  onMe: () {
                    if (family != null) _select(family, family.myId);
                  },
                  canopy: _canopy(family, locations, isLit ? lit : null),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  HomePanel _panel(
    FamilyState family,
    Member? lit, {
    required bool isOff,
    required bool hasMap,
  }) {
    final isMe = lit != null && family.isMe(lit);
    if (isOff && (lit == null || isMe)) {
      return protectionOffPanel(context, ref, family, _light);
    }
    if (lit == null) {
      return family.others.isEmpty
          ? alonePanel(family)
          : everybodyPanel(family, _light);
    }
    return isMe
        ? myPanel(context, ref, family, _light)
        : personPanel(context, ref, family, lit, _light, hasMap: hasMap);
  }

  Widget _canopy(FamilyState? family, Locations locations, String? lit) {
    final l10n = context.l10n;
    final words = ref.watch(wordsProvider);
    return FbCanopy(
      opening: _opening,
      selectedId: lit,
      onSelected: (id) => _select(family!, id),
      onInvite: family?.canManage ?? false
          ? () => unawaited(context.push<void>(Links.inviteSomebody))
          : null,
      people: [
        if (family != null) ...[
          for (final member in [...family.others, family.me])
            FbCanopyPerson(
              id: member.id,
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
              state: _stateOf(family, member, locations),
              spoken: words(member, context.format).spoken(l10n),
            ),
          for (final member in family.members)
            if (!member.isActive)
              FbCanopyPerson.invited(
                id: member.id,
                name: member.name,
                spoken: l10n.coreInvited,
              ),
        ],
      ],
    );
  }

  /// I know myself how my phone is doing. An emergency of mine concerns me as well.
  static FbPersonState _stateOf(
    FamilyState family,
    Member member,
    Locations locations,
  ) {
    final state = locations.stateOf(member);
    return family.isMe(member) && state != FbPersonState.sos
        ? FbPersonState.ok
        : state;
  }

  static bool _isGone(Member member) => switch (member.presence) {
    final presence? => presence.isOff && presence.state != PresenceState.sos,
    null => false,
  };

  List<MapPerson> _people(
    FamilyState family,
    Locations locations,
    String? lit, {
    required bool isOff,
  }) {
    final seen = {
      for (final member in family.active)
        // While my protection is off, nobody knows where I am, this phone neither. And
        // whoever is off would only stand where they were days ago.
        if (!(isOff && family.isMe(member)) && !_isGone(member))
          member: ?locations[member.id],
    };
    final farAway = lit != null
        ? const <String>{}
        : farAwayFromFamily({
            for (final MapEntry(key: member, value: location) in seen.entries)
              member.id: location.at,
          }, me: family.myId);
    return [
      for (final MapEntry(key: member, value: location) in seen.entries)
        _marker(
          location,
          member: member,
          state: _stateOf(family, member, locations),
          isLit: member.id == lit,
          isFarAway: farAway.contains(member.id),
          onTap: () => _select(family, member.id),
        ),
    ];
  }

  static MapPerson _marker(
    MemberLocation location, {
    Member? member,
    FbPersonState state = FbPersonState.ok,
    bool isLit = false,
    bool isFarAway = false,
    VoidCallback? onTap,
  }) => MapPerson(
    id: 'person-${location.memberId}',
    at: location.at,
    name: member?.name ?? '',
    colorIndex: member?.colorIndex ?? 0,
    photoUrl: member?.photoUrl,
    state: state,
    isLit: isLit,
    isFarAway: isFarAway,
    approximateRadiusM: location.approximate ? location.radiusM : null,
    accuracyM: location.point.accuracy,
    onTap: onTap,
  );
}
