import 'dart:async';

import 'package:fambrella/features/places/ui/edit_place_screen.dart';
import 'package:fambrella/features/places/ui/new_place_screen.dart';
import 'package:fambrella/features/places/ui/place_screen.dart';
import 'package:fambrella/features/places/ui/places_screen.dart';
import 'package:fambrella/features/places/ui/point_screen.dart';
import 'package:fambrella/modules/modules.dart';

const newPlacePath = '/places/new';
String editPlacePath(String id) => '/places/$id/edit';

/// Home, school, work: who is there, and who wants to know when somebody comes or goes.
final placesModule = FeatureModule(
  name: 'places',
  routes: [
    GoRoute(path: '/places', builder: (_, _) => const PlacesScreen()),
    // Before the pages with an id.
    GoRoute(path: newPlacePath, builder: (_, _) => const NewPlaceScreen()),
    GoRoute(path: Links.pointOnMap, builder: (_, _) => const PointScreen()),
    GoRoute(
      path: '/places/:id',
      builder: (_, state) => PlaceScreen(id: state.pathParameters['id']!),
    ),
    GoRoute(
      path: '/places/:id/edit',
      builder: (_, state) => EditPlaceScreen(id: state.pathParameters['id']!),
    ),
  ],
  mapLayer: (context, ref) => [
    for (final place
        in ref.watch(placesProvider).valueOrNull?.value ?? const <Place>[])
      MapPlace.quiet(
        id: 'place-${place.id}',
        at: place.at,
        name: context.format.place(place.name, place.kind),
        icon: place.kind.icon,
        onTap: () => unawaited(context.push(Links.place(place.id))),
      ),
  ],
  menu: [
    MenuEntry(
      group: MenuGroup.family,
      order: 30,
      icon: FbIcons.houseLine,
      label: (l) => l.placesTitle,
      path: '/places',
    ),
  ],
);
