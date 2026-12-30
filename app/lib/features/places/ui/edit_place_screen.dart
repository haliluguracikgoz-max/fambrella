import 'dart:async';

import 'package:fambrella/features/places/data/place_list.dart';
import 'package:fambrella/features/places/ui/new_place_screen.dart';
import 'package:fambrella/features/places/ui/place_or_gone.dart';
import 'package:fambrella/features/places/ui/place_picker.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The same page as for a new place, with the name instead of the question. Answers with
/// true when the place has been deleted.
class EditPlaceScreen extends StatelessWidget {
  const EditPlaceScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => PlaceOrGone(id: id, builder: _Edit.new);
}

class _Edit extends ConsumerStatefulWidget {
  const _Edit(this.place);

  final Place place;

  @override
  ConsumerState<_Edit> createState() => _EditState();
}

class _EditState extends ConsumerState<_Edit> {
  /// As it was when the page was opened, whatever somebody else changes meanwhile.
  late final Place _before = widget.place;
  TextEditingController? _field;

  TextEditingController get _name => _field!;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _field ??= TextEditingController(text: _nameBefore);
  }

  @override
  void dispose() {
    _field?.dispose();
    super.dispose();
  }

  /// Our own words stand in the language of whoever reads them, a name of the family as
  /// it was written.
  String get _nameBefore => isOurWord(_before.name)
      ? context.format.place(_before.name, _before.kind)
      : _before.name;

  String get _path => '${ref.read(familyPathProvider)}/places/${_before.id}';

  Future<void> _save(GeoPoint at, double metres) async {
    final name = _name.text.trim();
    final changes = {
      if (name != _nameBefore) 'name': name,
      if (at.distanceTo(_before.at) > 1) ...{'lat': at.lat, 'lng': at.lng},
      if (metres != _before.radiusM) 'radiusM': metres,
    };
    if (changes.isNotEmpty) {
      final places = ref.read(placesProvider.notifier);
      final answer = await ref.read(apiProvider).patch(_path, changes);
      final place = Place.fromJson(answer! as Json);
      unawaited(places.change((all) => all.withPlace(place), () async {}));
    }
    if (mounted) context.pop();
  }

  Future<void> _delete() async {
    final l10n = context.l10n;
    final isSure = await confirmFb(
      context,
      title: l10n.placesDeleteTitle(
        name: context.format.place(_before.name, _before.kind),
      ),
      message: l10n.placesDeleteBody,
      action: l10n.coreDelete,
      destructive: true,
    );
    if (!isSure || !mounted) return;
    final places = ref.read(placesProvider.notifier);
    try {
      await ref.read(apiProvider).delete(_path);
    } on ApiError catch (error) {
      // Somebody else was faster.
      if (!error.isGone) {
        if (mounted) showFbToast(context, error.text(context.l10n));
        return;
      }
    }
    if (mounted) context.pop(true);
    unawaited(places.change((all) => all.without(_before.id), () async {}));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return ListenableBuilder(
      listenable: _name,
      builder: (context, _) => PlacePicker(
        icon: _before.kind.icon,
        at: _before.at,
        metres: _before.radiusM,
        title: _NameField(_name),
        sizeWords: (distance) =>
            sizeWords(l10n, _before.kind, _name.text.trim(), distance),
        action: l10n.coreSave,
        onChosen: _name.text.trim().isEmpty ? null : _save,
        trailing: FbIconButton.floating(
          FbIcons.trash,
          label: l10n.placesDelete,
          onPressed: _delete,
        ),
      ),
    );
  }
}

/// The title itself can be changed. A long name takes a second line.
class _NameField extends StatelessWidget {
  const _NameField(this.name);

  final TextEditingController name;

  @override
  Widget build(BuildContext context) => Semantics(
    label: context.l10n.placesName,
    child: TextField(
      controller: name,
      style: context.type.title,
      maxLength: 40,
      maxLines: null,
      keyboardType: TextInputType.text,
      textInputAction: TextInputAction.done,
      textCapitalization: TextCapitalization.sentences,
      cursorColor: context.colors.rain,
      cursorWidth: 1.5,
      buildCounter:
          (_, {required currentLength, required isFocused, maxLength}) => null,
      decoration: const InputDecoration.collapsed(hintText: ''),
    ),
  );
}
