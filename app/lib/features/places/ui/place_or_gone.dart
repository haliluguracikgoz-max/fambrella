import 'package:fambrella/features/places/data/place_list.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A page about one place, as long as there is one.
class PlaceOrGone extends ConsumerStatefulWidget {
  const PlaceOrGone({required this.id, required this.builder, super.key});

  final String id;
  final Widget Function(Place place) builder;

  @override
  ConsumerState<PlaceOrGone> createState() => _PlaceOrGoneState();
}

class _PlaceOrGoneState extends ConsumerState<PlaceOrGone> {
  Place? _last;

  @override
  Widget build(BuildContext context) {
    final places = ref.watch(placesProvider);
    final place = places.hasError
        ? null
        : places.valueOrNull?.value.withId(widget.id);
    // Whoever has just deleted it sees this page once more while it closes.
    final isOpen = ModalRoute.isCurrentOf(context) ?? true;
    final shown = _last = place ?? (isOpen ? null : _last);
    if (shown != null) return widget.builder(shown);
    return FbPage(
      body: FbData(
        value: places,
        onRetry: ref.read(placesProvider.notifier).refresh,
        builder: (_, _) => const FbGone(),
      ),
    );
  }
}
