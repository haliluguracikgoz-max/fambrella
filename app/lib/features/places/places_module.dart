import 'package:fambrella/features/places/ui/place_screen.dart';
import 'package:fambrella/features/places/ui/places_screen.dart';
import 'package:fambrella/modules/modules.dart';

/// Home, school, work: who wants to know when somebody arrives or leaves.
final placesModule = FeatureModule(
  name: 'places',
  routes: [
    GoRoute(path: '/places', builder: (_, _) => const PlacesScreen()),
    GoRoute(
      path: '/places/:id',
      builder: (_, state) => PlaceScreen(id: state.pathParameters['id']!),
    ),
  ],
  mapLayer: (context, ref) => [
    for (final place
        in ref.watch(placesProvider).valueOrNull?.value ?? const <Place>[])
      MapPlace(
        id: 'place-${place.id}',
        at: place.at,
        radiusM: place.radiusM,
        name: place.name,
        icon: place.kind.icon,
        onTap: () => context.push(Links.place(place.id)),
      ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 30,
      icon: FbIcons.mapPin,
      label: (l) => l.placesTitle,
      path: '/places',
    ),
  ],
);
