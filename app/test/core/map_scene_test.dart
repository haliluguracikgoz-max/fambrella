import 'dart:math' as math;

import 'package:fambrella/core/map/geo.dart';
import 'package:fambrella/core/map/map_items.dart';
import 'package:fambrella/core/map/map_scene.dart';
import 'package:fambrella/core/map/map_view.dart';
import 'package:fambrella/core/map/marker_painter.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

const home = GeoPoint(40.9836, 29.0268);
const names = ['Ayşe', 'Mehmet', 'Zeynep', 'Can', 'Nermin', 'Kemal', 'Elif'];

void main() {
  final tapped = <String>[];
  setUp(tapped.clear);

  MapPerson person(
    int i, {
    GeoPoint at = home,
    bool isLit = false,
    bool isFollowed = false,
    bool isFarAway = false,
    FbPersonState state = FbPersonState.ok,
    double? approximateRadiusM,
    double? accuracyM,
  }) => MapPerson(
    id: names[i],
    at: at,
    name: names[i],
    colorIndex: i,
    isLit: isLit,
    isFollowed: isFollowed,
    isFarAway: isFarAway,
    state: state,
    approximateRadiusM: approximateRadiusM,
    accuracyM: accuracyM,
    onTap: () => tapped.add(names[i]),
  );

  MapScene sceneOf(List<MapItem> items, {double zoom = 15, MapScene? before}) =>
      MapScene(items, colors: FbColors.light, zoom: zoom, before: before);

  /// Who stands with whom, from back to front, the one in front of a group first.
  List<List<String>> crowdsOf(MapScene scene) => [
    for (final marker in scene.markers)
      [for (final item in marker.items) item.id],
  ];

  /// [pixels] east of home at zoom 15.
  GeoPoint east(double pixels) =>
      home.offset(pixels * Mercator.metresPerPixel(home.lat, 15), 90);

  FacesPainter facesOf(MapMarker marker) => marker.painter as FacesPainter;

  group('people', () {
    test('who have room keep a marker of their own at their own spot', () {
      final scene = sceneOf([person(0), person(1, at: east(50))]);
      expect(crowdsOf(scene), [
        ['Ayşe'],
        ['Mehmet'],
      ]);
      expect([for (final m in scene.markers) m.at], [home, east(50)]);
    });

    test('too close to be told apart share a marker in the middle', () {
      final scene = sceneOf([person(0), person(1, at: east(46))]);
      expect(crowdsOf(scene), [
        ['Ayşe', 'Mehmet'],
      ]);
      expect(scene.markers.single.at.distanceTo(east(23)), lessThan(0.1));
    });

    test('are three faces at most, then "+n"', () {
      String letters(int count) => facesOf(
        sceneOf([for (var i = 0; i < count; i++) person(i)]).markers.single,
      ).faces.map((face) => face.letter).join(' ');
      expect(letters(2), 'A M');
      expect(letters(3), 'A M Z');
      expect(letters(4), 'A M +2');
      expect(letters(7), 'A M +5');
    });

    test('part and join without flickering while somebody zooms', () {
      final people = [person(0), person(1, at: east(30))];
      MapScene at(double zoom, MapScene? before) =>
          sceneOf(people, zoom: zoom, before: before);
      final together = at(15, null);
      final apart = at(16.5, null);
      expect(together.markers, hasLength(1));
      expect(apart.markers, hasLength(2));
      // Between the two limits everything stays as it is.
      expect(at(15.8, together).markers, hasLength(1));
      expect(at(15.8, apart).markers, hasLength(2));
      // Beyond them it does not matter how it was.
      expect(at(16.1, together).markers, hasLength(2));
      expect(at(15.6, apart).markers, hasLength(1));
    });

    test('come to rest at once, wherever they are', () {
      final random = math.Random(7);
      for (var round = 0; round < 500; round++) {
        final people = [
          for (var i = 0; i < 2 + random.nextInt(names.length - 1); i++)
            person(
              i,
              at: home.offset(
                random.nextDouble() * 900,
                random.nextDouble() * 360,
              ),
              isLit: i == 0 && round.isEven,
              state: i == 1 && round % 3 == 0
                  ? FbPersonState.sos
                  : FbPersonState.ok,
            ),
        ];
        MapScene? scene;
        for (final zoom in [12.0, 13.0, 14.0, 15.0, 14.5, 13.5, 12.5]) {
          scene = sceneOf(people, zoom: zoom, before: scene);
          final again = sceneOf(people, zoom: zoom, before: scene);
          expect(crowdsOf(again), crowdsOf(scene), reason: 'round $round');
          expect(
            crowdsOf(scene).expand((ids) => ids).toSet(),
            hasLength(people.length),
            reason: 'everybody is there once',
          );
        }
      }
    });

    test('change as little as possible during one slow zoom', () {
      final random = math.Random(11);
      for (var round = 0; round < 60; round++) {
        final people = [
          for (var i = 0; i < names.length; i++)
            person(
              i,
              at: home.offset(
                random.nextDouble() * 900,
                random.nextDouble() * 360,
              ),
            ),
        ];
        MapScene? scene;
        var changes = 0;
        for (var zoom = 10.0; zoom < 18; zoom += 0.02) {
          final next = sceneOf(people, zoom: zoom, before: scene);
          if (scene != null) {
            Set<String> keys(MapScene of) => {
              for (final ids in crowdsOf(of)) ([...ids]..sort()).join(','),
            };
            if (!keys(next).containsAll(keys(scene)) ||
                !keys(scene).containsAll(keys(next))) {
              changes++;
            }
          }
          scene = next;
        }
        // Seven people who part one after the other change the picture six times.
        expect(changes, lessThanOrEqualTo(8), reason: 'round $round');
      }
    });

    test('keep the id of their marker when others join, so that it glides', () {
      final alone = sceneOf([person(0), person(1, at: east(300))]);
      expect([for (final m in alone.markers) m.id], ['Ayşe', 'Mehmet']);
      expect(sceneOf([person(0), person(1)]).markers.single.id, 'Ayşe');
      // Also when the other one stands in front.
      final lit = sceneOf([person(0), person(1, isLit: true)]);
      expect(lit.markers.single.id, 'Ayşe');
    });

    test('who have not changed are the same picture', () {
      final people = [person(0), person(1, isLit: true)];
      expect(sceneOf(people).markers, sceneOf(people).markers);
      expect(
        sceneOf([person(0, state: FbPersonState.phoneOff)]).markers,
        isNot(sceneOf([person(0)]).markers),
      );
    });
  });

  group('whoever stands out', () {
    test('leads the group at their own spot, however many are there', () {
      for (final front in [
        person(6, at: east(8), isLit: true),
        person(6, at: east(8), isFollowed: true),
        person(6, at: east(8), state: FbPersonState.sos),
      ]) {
        final scene = sceneOf([for (var i = 0; i < 6; i++) person(i), front]);
        final marker = scene.markers.single;
        expect(marker.items.first.id, 'Elif');
        expect(marker.at, front.at);
        expect(facesOf(marker).leads, isTrue);
        expect(facesOf(marker).faces.map((f) => f.letter), ['E', 'A', '+5']);
      }
    });

    test('is never behind "+n", not next to others who stand out either', () {
      final scene = sceneOf([
        for (var i = 0; i < 4; i++) person(i),
        person(4, state: FbPersonState.sos),
        person(5, isLit: true),
        person(6, isFollowed: true),
      ]);
      final faces = facesOf(scene.markers.single).faces;
      expect(faces.map((f) => f.letter), ['K', 'N', 'E', '+4']);
      expect(faces.first.ring, FbColors.light.sun);
      expect(faces[1].ring, FbColors.light.sos);
      expect(faces.first.radius, greaterThan(faces[1].radius));
    });

    test('is in front of everybody else', () {
      final scene = sceneOf([
        person(0, isLit: true),
        person(1, at: east(80), state: FbPersonState.sos),
        person(2, at: east(160)),
      ]);
      expect(crowdsOf(scene), [
        ['Zeynep'],
        ['Mehmet'],
        ['Ayşe'],
      ]);
    });

    test('alone shows how exact the position is', () {
      expect(sceneOf([person(0, accuracyM: 400)]).areas, isEmpty);
      final lit = person(0, accuracyM: 400, isLit: true);
      expect(sceneOf([lit]).areas.single.radiusM, 400);
      // Too small to be seen from far away.
      expect(sceneOf([lit], zoom: 11).areas, isEmpty);
    });
  });

  group('somebody of whom only the area is known', () {
    const radius = 1500.0;

    test('is a circle with the face on its rim, without a tail', () {
      final scene = sceneOf([person(0, approximateRadiusM: radius)], zoom: 12);
      final area = scene.areas.single;
      expect((area.at, area.radiusM), (home, radius));
      final marker = scene.markers.single;
      expect(marker.at.distanceTo(home), closeTo(radius, 5));
      expect(facesOf(marker).hasTail, isFalse);
      // The middle of the face is on the rim.
      expect(facesOf(marker).anchor, facesOf(marker).size.center(Offset.zero));
    });

    test('stands with the others where the circle is small', () {
      final scene = sceneOf([
        person(0, approximateRadiusM: radius),
        person(1),
      ], zoom: 9);
      expect(crowdsOf(scene), [
        ['Ayşe', 'Mehmet'],
      ]);
      // The tail means the one whose position is known.
      expect(scene.markers.single.at, home);
      expect(facesOf(scene.markers.single).hasTail, isTrue);
      expect(scene.areas, hasLength(1));
    });

    test('never gets a tail, not together with others like that either', () {
      for (final isLit in [true, false]) {
        final scene = sceneOf([
          person(0, approximateRadiusM: radius, isLit: isLit),
          person(1, approximateRadiusM: radius),
        ], zoom: 12);
        expect(facesOf(scene.markers.single).hasTail, isFalse);
      }
    });
  });

  group('a tap', () {
    const size = Size(360, 600);
    MapCamera? closer;
    setUp(() => closer = null);

    bool tap(MapScene scene, Offset fromHome, {double zoom = 15}) {
      final view = MapView.at(
        home,
        position: size.center(Offset.zero),
        zoom: zoom,
        size: size,
      );
      return scene.tap(
        view.offsetOf(home) + fromHome,
        view: view,
        padding: EdgeInsets.zero,
        onCloser: (camera) => closer = camera,
      );
    }

    test('on a face means this person, also among others at one address', () {
      final scene = sceneOf([person(0), person(1), person(2)]);
      expect(tap(scene, const Offset(-33, -30)), isTrue);
      expect(tap(scene, const Offset(0, -30)), isTrue);
      expect(tap(scene, const Offset(33, -30)), isTrue);
      expect(tapped, ['Ayşe', 'Mehmet', 'Zeynep']);
      expect(tap(scene, const Offset(120, -30)), isFalse);
      expect(closer, isNull);
    });

    test('on "+n" means the first of those behind it', () {
      final scene = sceneOf([for (var i = 0; i < 5; i++) person(i)]);
      tap(scene, const Offset(33, -30));
      expect(tapped, ['Zeynep']);
    });

    test('on a group that can part goes closer until it does', () {
      final people = [person(0), person(1), person(2, at: east(400))];
      final far = sceneOf(people, zoom: 11);
      expect(far.markers, hasLength(1));
      expect(tap(far, const Offset(0, -30), zoom: 11), isTrue);
      expect(tapped, isEmpty);

      final zoom = MapView.of(closer!, size, EdgeInsets.zero).zoom;
      final near = sceneOf(people, zoom: zoom, before: far);
      expect(crowdsOf(near), [
        ['Ayşe', 'Mehmet'],
        ['Zeynep'],
      ]);
      // The two at one address never part, so now a tap means a face.
      closer = null;
      tap(near, const Offset(-16, -30), zoom: zoom);
      expect(tapped, ['Ayşe']);
      expect(closer, isNull);
    });

    test('goes to whoever is in front, and past what does nothing', () {
      const dot = MapDot(id: 'dot', at: home);
      final place = MapPlace(
        id: 'place',
        at: home,
        name: 'Ev',
        icon: const IconData(0xe2c2),
        onTap: () => tapped.add('Ev'),
      );
      tap(sceneOf([place, dot]), Offset.zero);
      final scene = sceneOf([place, person(0)]);
      tap(scene, const Offset(0, -30));
      tap(scene, const Offset(0, 8));
      expect(tapped, ['Ev', 'Ayşe', 'Ev']);
    });
  });

  test('places are there from close by, where nobody stands', () {
    const place = MapPlace.quiet(
      id: 'place',
      at: home,
      name: 'Ev',
      icon: IconData(0xe2c2),
    );
    bool isShown(MapScene scene) => scene.markers.any((m) => m.id == 'place');
    expect(isShown(sceneOf([place], zoom: 13.9)), isFalse);
    expect(isShown(sceneOf([place], zoom: 14)), isTrue);
    expect(isShown(sceneOf([place, person(0, at: east(60))])), isTrue);
    expect(isShown(sceneOf([place, person(0, at: east(10))])), isFalse);
    // Somebody further south whose face would cover the sign.
    final south = home.offset(30 * Mercator.metresPerPixel(home.lat, 15), 180);
    expect(isShown(sceneOf([place, person(0, at: south)])), isFalse);
  });

  group('somebody far away', () {
    const size = Size(360, 640);
    const padding = EdgeInsets.only(top: 130, bottom: 290);
    final view = MapView.of(const MapAt(home), size, padding);

    List<EdgeMarker> atTheEdge(List<MapItem> items, {MapView? from}) =>
        MapScene.atTheEdge(
          items,
          view: from ?? view,
          padding: padding,
          colors: FbColors.light,
        );

    const berlin = GeoPoint(52.52, 13.405);
    const izmir = GeoPoint(38.42, 27.14);

    test('waits at the edge, in the direction where they are', () {
      final [elif] = atTheEdge([
        person(0),
        person(6, at: berlin, isFarAway: true),
      ]);
      expect(elif.people.single.id, 'Elif');
      // North-west: at the upper edge of the part that is not covered, on the left.
      expect(elif.at.dy, 160);
      expect(elif.at.dx, inInclusiveRange(90, 120));
      expect((elif.painter as FacesPainter).hasTail, isFalse);

      final [kemal] = atTheEdge([person(5, at: izmir, isFarAway: true)]);
      expect(kemal.at.dy, 320);
      expect(kemal.at.dx, inInclusiveRange(30, 180));
    });

    test('shares the edge with others in the same direction', () {
      final [marker] = atTheEdge([
        person(5, at: berlin, isFarAway: true),
        person(6, at: berlin, isFarAway: true),
      ]);
      expect([for (final one in marker.people) one.id], ['Kemal', 'Elif']);
      final faces = (marker.painter as FacesPainter).size.width;
      expect(marker.at.dx - faces / 2, greaterThan(0 - 14));
    });

    test('is a marker like any other where the map shows their city', () {
      final there = MapView.of(const MapAt(berlin), size, padding);
      expect(
        atTheEdge([person(6, at: berlin, isFarAway: true)], from: there),
        isEmpty,
      );
    });
  });

  group('the camera', () {
    const size = Size(360, 800);
    const padding = EdgeInsets.only(top: 130, bottom: 288);

    test('fits everybody into the part that is not covered', () {
      final points = [home, home.offset(4000, 40), home.offset(9000, 300)];
      final view = MapView.of(MapFit(points), size, padding);
      for (final point in points) {
        final at = view.offsetOf(point);
        expect(at.dx, inInclusiveRange(40 - 0.1, 320 + 0.1));
        // A marker of 53 stands above its point.
        expect(at.dy, inInclusiveRange(130 + 64 - 0.1, 512 - 24 + 0.1));
      }
    });

    test('is never closer than it has to be', () {
      expect(MapView.of(const MapFit([home]), size, padding).zoom, 15);
      expect(MapView.of(const MapFit([]), size, padding).zoom, 10);
    });

    test('sees the whole circle of somebody who is there roughly', () {
      final view = MapView.of(
        MapFit(person(0, approximateRadiusM: 1500).extent),
        size,
        padding,
      );
      final radius = view.pixels(1500, home.lat);
      expect(2 * radius, inInclusiveRange(200, 282));
    });

    test('has the marker of the lit person in the middle', () {
      final view = MapView.of(const MapAt.person(home), size, padding);
      expect(view.offsetOf(home).dx, closeTo(180, 0.01));
      // The free part goes from 130 to 512, the marker is 67 high.
      expect(view.offsetOf(home).dy - 33.5, closeTo(321, 1));
    });

    test('finds the point under a finger', () {
      final view = MapView.of(const MapAt(home), size, padding);
      final at = view.offsetOf(home.offset(200, 30));
      expect(view.pointAt(at).distanceTo(home.offset(200, 30)), lessThan(0.01));
      final moved = view.shifted(const Offset(10, 20));
      expect(moved.offsetOf(home), view.offsetOf(home) + const Offset(10, 20));
    });
  });
}
