import 'dart:async';

import 'package:fambrella/features/places/data/place_list.dart';
import 'package:fambrella/features/places/ui/place_mark.dart';
import 'package:fambrella/features/places/ui/place_picker.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// A new place: first what it is, then where. Both are one page, so that the ring that
/// was tapped can fly onto the map and become the ring of the place.
class NewPlaceScreen extends ConsumerStatefulWidget {
  const NewPlaceScreen({this.isFirst = false, super.key});

  /// Stands where the list of the places will be as soon as there is one.
  final bool isFirst;

  @override
  ConsumerState<NewPlaceScreen> createState() => _NewPlaceScreenState();
}

class _NewPlaceScreenState extends ConsumerState<NewPlaceScreen>
    with SingleTickerProviderStateMixin {
  late final _turn = AnimationController(vsync: this);
  late final _eased = CurvedAnimation(
    parent: _turn,
    curve: Curves.easeInOutCubic,
  );
  final _rings = {for (final kind in PlaceKind.values) kind: GlobalKey()};

  /// What is looked for on the map. Null while nothing is chosen.
  ({String id, PlaceKind kind, String name})? _wanted;
  RingStart? _start;

  @override
  void dispose() {
    _eased.dispose();
    _turn.dispose();
    super.dispose();
  }

  Future<void> _choose(PlaceKind kind) async {
    final l10n = context.l10n;
    final places = ref.read(placesProvider).valueOrNull?.value ?? const [];
    final isTaken = places.any((place) => place.kind == kind);
    final name = kind == PlaceKind.other || isTaken
        ? await showFbSheet<String>(context, builder: (_) => const _NameSheet())
        : _word(l10n, kind);
    if (name == null || !mounted) return;

    final ring = _rings[kind]!.currentContext!.findRenderObject()! as RenderBox;
    setState(() {
      // Asking again after a lost answer must not make a second place.
      _wanted = (id: const Uuid().v4(), kind: kind, name: name);
      _start = context.reduceMotion
          ? null
          : RingStart(
              box: ring.localToGlobal(Offset.zero) & ring.size,
              word: _word(l10n, kind),
              wordScale: _wordScale(
                context,
                _word(l10n, kind),
                ring.size.width,
              ),
            );
    });
    _turn.duration = context.reduceMotion ? FbMotion.fast : FbMotion.turn;
    unawaited(_turn.forward());
  }

  Future<void> _backToKinds() async {
    await _turn.reverse();
    if (mounted) setState(() => _wanted = null);
  }

  Future<void> _save(GeoPoint at, double metres) async {
    final wanted = _wanted!;
    final path = '${ref.read(familyPathProvider)}/places';
    final places = ref.read(placesProvider.notifier);
    final answer = await ref.read(apiProvider).post(path, {
      'id': wanted.id,
      'name': wanted.name,
      'kind': wanted.kind.name,
      'lat': at.lat,
      'lng': at.lng,
      'radiusM': metres,
    });
    final place = Place.fromJson(answer! as Json);
    if (mounted) {
      final page = Links.place(place.id);
      whenInFront(
        context,
        () => widget.isFirst
            ? unawaited(context.push(page))
            : context.pushReplacement(page),
      );
    }
    // The list may know it already from the live connection.
    unawaited(places.change((all) => all.withPlace(place), () async {}));
  }

  @override
  Widget build(BuildContext context) {
    final wanted = _wanted;
    return PopScope(
      canPop: wanted == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_backToKinds());
      },
      child: AnimatedBuilder(
        animation: _turn,
        builder: (context, map) => Stack(
          fit: StackFit.expand,
          children: [
            // Gone when the map has arrived, otherwise both pages would show a toast.
            if (!_turn.isCompleted)
              ExcludeSemantics(
                excluding: wanted != null,
                child: _Kinds(
                  rings: _rings,
                  onChosen: _choose,
                  flying: _start == null ? null : wanted?.kind,
                ),
              ),
            if (map != null)
              IgnorePointer(
                key: const ValueKey('map'),
                ignoring: _turn.isAnimating,
                child: map,
              ),
          ],
        ),
        child: wanted == null
            ? null
            : PlacePicker(
                icon: wanted.kind.icon,
                title: FbTitle(
                  _whereIs(context.format, wanted.kind, wanted.name),
                ),
                sizeWords: (distance) =>
                    sizeWords(context.l10n, wanted.kind, wanted.name, distance),
                action: context.l10n.placesChoose,
                onChosen: _save,
                onBack: _backToKinds,
                arrival: _eased,
                start: _start,
              ),
      ),
    );
  }

  static String _whereIs(FbFormat format, PlaceKind kind, String name) {
    final l10n = format.l10n;
    return isOurWord(name)
        ? switch (kind) {
            PlaceKind.home => l10n.placesWhereHome,
            PlaceKind.school => l10n.placesWhereSchool,
            PlaceKind.work => l10n.placesWhereWork,
            PlaceKind.other => l10n.placesWhereNamed(
              name: format.isolate(name),
            ),
          }
        : l10n.placesWhereNamed(name: format.isolate(name));
  }
}

/// What the ring on the map means.
String sizeWords(L10n l10n, PlaceKind kind, String name, String distance) =>
    switch (kind) {
      PlaceKind.home when isOurWord(name) => l10n.placesSizeHome(
        distance: distance,
      ),
      PlaceKind.school when isOurWord(name) => l10n.placesSizeSchool(
        distance: distance,
      ),
      PlaceKind.work when isOurWord(name) => l10n.placesSizeWork(
        distance: distance,
      ),
      _ => l10n.placesSizeNamed(distance: distance),
    };

String _word(L10n l10n, PlaceKind kind) => switch (kind) {
  PlaceKind.home => l10n.corePlaceHome,
  PlaceKind.school => l10n.corePlaceSchool,
  PlaceKind.work => l10n.corePlaceWork,
  PlaceKind.other => l10n.placesOther,
};

/// Large words stop growing where they fill the ring.
double _wordScale(BuildContext context, String word, double ring) =>
    scaleThatFits(
      context,
      [word],
      style: context.type.heading,
      width: ring - 32,
    );

/// Four rings to choose from.
class _Kinds extends StatelessWidget {
  const _Kinds({
    required this.rings,
    required this.onChosen,
    required this.flying,
  });

  final Map<PlaceKind, GlobalKey> rings;
  final ValueChanged<PlaceKind> onChosen;

  /// Its ring is on the way to the map and must not be seen twice.
  final PlaceKind? flying;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    Widget ring(PlaceKind kind) => Expanded(
      child: Opacity(
        opacity: kind == flying ? 0 : 1,
        child: _Ring(
          key: rings[kind],
          icon: kind.icon,
          word: _word(l10n, kind),
          onTap: () => onChosen(kind),
        ),
      ),
    );
    return FbPage(
      title: l10n.placesNewTitle,
      subtitle: l10n.placesNewLine,
      body: Padding(
        padding: const EdgeInsets.fromLTRB(20, 72, 20, 0),
        child: Column(
          spacing: FbSpace.x4,
          children: [
            Row(
              spacing: FbSpace.x4,
              children: [ring(PlaceKind.home), ring(PlaceKind.school)],
            ),
            Row(
              spacing: FbSpace.x4,
              children: [ring(PlaceKind.work), ring(PlaceKind.other)],
            ),
          ],
        ),
      ),
    );
  }
}

class _Ring extends StatelessWidget {
  const _Ring({
    required this.icon,
    required this.word,
    required this.onTap,
    super.key,
  });

  final IconData icon;
  final String word;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AspectRatio(
      aspectRatio: 1,
      child: Semantics(
        button: true,
        child: FbTap(
          onTap: onTap,
          color: c.card,
          shape: CircleBorder(side: BorderSide(color: c.line)),
          child: LayoutBuilder(
            builder: (context, space) => MediaQuery.withClampedTextScaling(
              maxScaleFactor: _wordScale(context, word, space.maxWidth),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: RingStart.gap,
                children: [
                  Icon(icon, size: RingStart.icon),
                  Text(word, style: context.type.heading),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "Adı ne?" for whatever has no word of ours, or when there is one of the kind already.
class _NameSheet extends StatefulWidget {
  const _NameSheet();

  @override
  State<_NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends State<_NameSheet> {
  final _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _done() {
    final name = _name.text.trim();
    if (name.isNotEmpty) Navigator.of(context).pop(name);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: l10n.placesNameTitle,
      actions: [
        ListenableBuilder(
          listenable: _name,
          builder: (context, _) => FbButton(
            l10n.coreContinue,
            onPressed: _name.text.trim().isEmpty ? null : _done,
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _name,
            spokenLabel: l10n.placesName,
            autofocus: true,
            maxLength: 40,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _done(),
          ),
        ),
      ],
    );
  }
}
