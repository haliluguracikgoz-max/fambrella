import 'dart:async';
import 'dart:typed_data';

import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/map/drawn_map.dart';
import 'package:fambrella/core/map/map_copyright.dart';
import 'package:fambrella/core/map/map_proof.dart';
import 'package:fambrella/core/map/real_map.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

import '../support/fake_map.dart';
import '../support/shots.dart';

const _here = GeoPoint(40.9985, 29.0420);
const _screen = Size(360, 800);
const _sheet = EdgeInsets.only(top: 90, bottom: 300);

/// A map whose items, padding and look can be changed from outside.
class _Stage {
  _Stage({
    this.isReal = true,
    this.items = const [],
    this.camera = const MapAt(_here),
    this.padding = EdgeInsets.zero,
    this.gestures = true,
    this.isOnline = true,
    this.draws = true,
  });

  final bool isReal;
  final bool gestures;
  final bool isOnline;

  /// Whether the native map shows its markers. Null when nobody can tell.
  final bool? draws;
  final proof = MapProof();
  final MapCamera camera;
  List<MapItem> items;
  EdgeInsets padding;

  final controller = FbMapController();
  final native = FakeNativeMap.install();
  final taps = <GeoPoint>[];
  final opened = <Uri>[];
  int byHand = 0;
  bool _hasBegun = false;
  late StateSetter _set;

  FakeNativeMap get map => native.last;

  Future<void> begin(
    WidgetTester tester, {
    Look look = Look.tr,
    bool loads = true,
  }) async {
    if (!_hasBegun) addTearDown(controller.dispose);
    _hasBegun = true;
    await pumpFb(
      tester,
      (_) => ProviderScope(
        overrides: [
          mapBuilderProvider.overrideWithValue(
            isReal ? RealMap.new : DrawnMap.new,
          ),
          appConfigProvider.overrideWithValue(
            AppConfig(
              apiBase: Uri.parse('https://api.example.com'),
              mapBase: Uri.parse('https://tiles.example.com'),
              siteBase: Uri.parse('https://www.example.com'),
            ),
          ),
          networkProvider.overrideWith((_) => Stream.value(isOnline)),
          drawMarkerProvider.overrideWithValue(
            (_, _) => Future.value(Uint8List(0)),
          ),
          mapProofProvider.overrideWithValue(proof),
          readMapProvider.overrideWithValue(
            (size, points) => map.read(size, points, draws: draws),
          ),
          openOutsideProvider.overrideWithValue((uri) async {
            opened.add(uri);
            return true;
          }),
        ],
        child: StatefulBuilder(
          builder: (_, set) {
            _set = set;
            return FbMap(
              camera: camera,
              items: items,
              padding: padding,
              gestures: gestures,
              controller: controller,
              onTap: taps.add,
              onMovedByHand: () => byHand++,
            );
          },
        ),
      ),
      look: look,
    );
    await tester.pump();
    if (isReal && loads) map.loadStyle();
    await tester.pumpAndSettle();
  }

  void change(VoidCallback change) => _set(change);
}

MapPerson _person(
  String id,
  GeoPoint at, {
  VoidCallback? onTap,
  bool isLit = false,
}) => MapPerson(
  id: id,
  at: at,
  name: id,
  colorIndex: id.length,
  isLit: isLit,
  onTap: onTap,
);

void _expectNear(GeoPoint? actual, GeoPoint wanted, {double metres = 1}) {
  expect(actual, isNotNull);
  expect(actual!.distanceTo(wanted), lessThan(metres));
}

void main() {
  group('the camera', () {
    final cameras = <String, MapCamera>{
      'at a point': const MapAt(_here, zoom: 13),
      'at a person': const MapAt.person(_here),
      'at everybody': MapFit([_here, _here.offset(4000, 60)]),
      'far out': const MapAt.farOut(),
    };
    for (final MapEntry(key: name, value: camera) in cameras.entries) {
      testWidgets('looks $name like the drawn map does', (tester) async {
        final drawn = _Stage(isReal: false, camera: camera, padding: _sheet);
        await drawn.begin(tester);
        final real = _Stage(camera: camera, padding: _sheet);
        await tester.pumpWidget(const SizedBox());
        await real.begin(tester);

        _expectNear(
          real.controller.center.value,
          drawn.controller.center.value!,
        );
        final zoom = drawn.controller.zoom.value!;
        expect(real.controller.zoom.value, closeTo(zoom, 1e-6));
        // And the native map really looks there.
        _expectNear(
          real.map
              .view(_screen)
              .pointAt(_sheet.deflateRect(Offset.zero & _screen).center),
          drawn.controller.center.value!,
        );
        expect(real.map.camera.zoom, closeTo(zoom, 1e-6));
      });
    }

    for (final isReal in [true, false]) {
      final name = isReal ? 'the real map' : 'the drawn map';
      testWidgets('$name keeps the same thing in the middle when the sheet '
          'rests somewhere else', (tester) async {
        final stage = _Stage(isReal: isReal, padding: _sheet);
        await stage.begin(tester);
        _expectNear(stage.controller.center.value, _here);
        stage.change(() => stage.padding = const EdgeInsets.only(bottom: 80));
        await tester.pumpAndSettle();
        _expectNear(stage.controller.center.value, _here);
      });

      testWidgets('$name tells where it looks after a move', (tester) async {
        final stage = _Stage(isReal: isReal, padding: _sheet);
        await stage.begin(tester);
        final there = _here.offset(300, 45);
        stage.controller.move(MapAt(there, zoom: 16));
        await tester.pumpAndSettle();
        _expectNear(stage.controller.center.value, there);
        expect(stage.controller.zoom.value, 16);
      });
    }

    testWidgets('walks to what is near and flies to what is far', (
      tester,
    ) async {
      final stage = _Stage();
      await stage.begin(tester);
      stage.map.moves.clear();
      stage.controller.move(MapAt(_here.offset(200, 0)));
      await tester.pumpAndSettle();
      stage.controller.move(MapAt(_here.offset(80000, 0)));
      await tester.pumpAndSettle();
      expect(stage.map.moves, ['ease 800', 'fly 1400']);
    });

    testWidgets('is there at once when motion is reduced', (tester) async {
      final stage = _Stage();
      await stage.begin(tester, look: const Look(reduceMotion: true));
      stage.map.moves.clear();
      stage.controller.move(MapAt(_here.offset(200, 0)));
      await tester.pumpAndSettle();
      expect(stage.map.moves, ['jump']);
    });

    testWidgets('stays where a finger has left it', (tester) async {
      final stage = _Stage(padding: _sheet);
      await stage.begin(tester);
      final finger = await tester.startGesture(const Offset(180, 300));
      await finger.moveBy(const Offset(0, 60));
      stage.map.go(
        const ml.CameraPosition(target: ml.LatLng(41.01, 29.05), zoom: 14),
      );
      await finger.up();
      await tester.pumpAndSettle();
      expect(stage.byHand, 1);
      stage.map.moves.clear();
      stage.change(() => stage.padding = const EdgeInsets.only(bottom: 80));
      await tester.pumpAndSettle();
      expect(stage.map.moves, isEmpty);
      // The middle of what is free is another point now.
      _expectNear(
        stage.controller.center.value,
        stage.map.view(_screen).pointAt(const Offset(180, 360)),
      );
    });

    testWidgets('looks where it was told to while it was loading', (
      tester,
    ) async {
      final stage = _Stage();
      stage.controller.move(const MapAt(GeoPoint(38.42, 27.14)));
      await stage.begin(tester);
      expect(stage.map.camera.target.latitude, closeTo(38.42, 1e-6));
    });
  });

  group('nobody vanishes', () {
    final items = [
      _person('mehmet', _here),
      MapLine(id: 'rest', points: [_here, _here.offset(500, 90)], dashed: true),
    ];
    final faces = find.byWidgetPredicate(
      (widget) =>
          widget is CustomPaint && '${widget.painter}'.contains('_Symbols'),
    );

    testWidgets('a map that shows the square draws the faces', (tester) async {
      final stage = _Stage(items: items);
      await stage.begin(tester);
      expect(stage.map.proofs, 1);
      expect(stage.proof.draws, isTrue);
      expect(stage.map.places, hasLength(1), reason: 'the square is gone');
      _expectNear(stage.map.places.single, _here);
      expect(faces, findsNothing);

      // It lies in the phone, so the next map does not ask again.
      stage.map.loadStyle();
      await tester.pumpAndSettle();
      expect(stage.map.proofs, 1);
      expect(stage.map.places, hasLength(1));
    });

    testWidgets('above a map that leaves them out they are drawn by Flutter', (
      tester,
    ) async {
      final stage = _Stage(items: items, draws: false);
      await stage.begin(tester);
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      expect(stage.proof.draws, isFalse);
      expect(faces, findsOneWidget);
      expect(stage.map.places, isEmpty);
      expect(stage.map.features('fb-ways'), isEmpty);

      // And they go along with the streets.
      final middle = _screen.center(Offset.zero);
      PaintPattern beginsAt(double x) => paints
        ..something(
          (method, arguments) =>
              method == #drawCircle &&
              ((arguments.first as Offset).dx - x).abs() < 0.01,
        );
      expect(faces, beginsAt(middle.dx));
      stage.map.go(
        ml.CameraPosition(
          target: ml.LatLng(_here.lat, _here.offset(300, 90).lng),
          zoom: stage.map.camera.zoom,
        ),
      );
      await tester.pump();
      final there = stage.map.view(_screen).offsetOf(_here);
      expect(there.dx, lessThan(middle.dx - 20));
      expect(faces, beginsAt(there.dx));
    });

    testWidgets('without an answer Flutter draws them, until the next map', (
      tester,
    ) async {
      final stage = _Stage(items: items, draws: null);
      await stage.begin(tester);
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      expect(stage.proof.draws, isNull);
      expect(faces, findsOneWidget);
      expect(stage.map.places, isEmpty);
    });
  });

  group('on the map', () {
    testWidgets('circles lie below the names and faces above them', (
      tester,
    ) async {
      final stage = _Stage(
        items: [
          const MapPlace(id: 'home', at: _here, name: 'Ev', radiusM: 150),
          MapLine(id: 'way', points: [_here, _here.offset(500, 90)]),
          _person('mehmet', _here),
        ],
      );
      await stage.begin(tester);
      expect(stage.map.layers, [
        'land',
        'street',
        'fb-areas-fill',
        'fb-areas-line',
        'house-number',
        'town',
        'fb-ways-edge',
        'fb-ways-line',
        'fb-ways-dots',
        'fb-markers-symbol',
      ]);
      expect(stage.map.features('fb-areas'), hasLength(1));
      expect(stage.map.tolerances['fb-areas'], 0, reason: 'a round circle');
      expect(stage.map.features('fb-ways'), hasLength(1));
      _expectNear(stage.map.places.single, _here);
      expect(
        (stage.map.features('fb-markers').single['properties'] as Map)['image'],
        isIn(stage.map.images),
      );
    });

    testWidgets('somebody who has moved glides to the new place', (
      tester,
    ) async {
      final stage = _Stage(items: [_person('mehmet', _here)]);
      await stage.begin(tester);
      final there = _here.offset(100, 90);
      stage.change(() => stage.items = [_person('mehmet', there)]);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump();
      final onTheWay = stage.map.places.single;
      expect(onTheWay.distanceTo(_here), greaterThan(5));
      expect(onTheWay.distanceTo(there), greaterThan(5));
      await tester.pumpAndSettle();
      _expectNear(stage.map.places.single, there, metres: 0.01);
    });

    testWidgets('nobody glides when motion is reduced', (tester) async {
      final stage = _Stage(items: [_person('mehmet', _here)]);
      await stage.begin(tester, look: const Look(reduceMotion: true));
      final there = _here.offset(100, 90);
      stage.change(() => stage.items = [_person('mehmet', there)]);
      await tester.pump();
      await tester.pump();
      _expectNear(stage.map.places.single, there, metres: 0.01);
    });

    testWidgets('two who stand close part when a finger zooms in', (
      tester,
    ) async {
      final other = _here.offset(60, 90);
      final stage = _Stage(
        camera: const MapAt(_here, zoom: 13),
        items: [_person('ayse', _here), _person('mehmet', other)],
      );
      await stage.begin(tester);
      expect(stage.map.places, hasLength(1));
      stage.map.go(
        ml.CameraPosition(target: stage.map.camera.target, zoom: 17),
      );
      await tester.pumpAndSettle();
      expect(stage.map.places, hasLength(2));
      expect(stage.map.places.any((at) => at.distanceTo(other) < 0.01), isTrue);
    });

    testWidgets('everything is there again in the dark', (tester) async {
      final stage = _Stage(items: [_person('mehmet', _here)]);
      await stage.begin(tester);
      expect(
        stage.map.style,
        'https://tiles.example.com/styles/light.json?lang=tr',
      );
      await stage.begin(tester, look: Look.trDark);
      expect(
        stage.map.style,
        'https://tiles.example.com/styles/dark.json?lang=tr',
      );
      expect(stage.map.places, hasLength(1));
    });
  });

  group('a finger', () {
    testWidgets('on a face means this person and not the map', (tester) async {
      var tapped = 0;
      final stage = _Stage(
        items: [_person('mehmet', _here, onTap: () => tapped++)],
      );
      await stage.begin(tester);
      // The tail stands on the point, the face above it.
      await tester.tapAt(const Offset(180, 370));
      stage.map.click(_here);
      expect(tapped, 1);
      expect(stage.taps, isEmpty);
      expect(stage.byHand, 0);
      await tester.pumpAndSettle();
    });

    testWidgets('on a group that can part takes the map there', (tester) async {
      final tapped = <String>[];
      final stage = _Stage(
        camera: const MapAt(_here, zoom: 11),
        items: [
          _person('mehmet', _here, onTap: () => tapped.add('mehmet')),
          _person(
            'zeynep',
            _here.offset(400, 90),
            onTap: () => tapped.add('zeynep'),
          ),
        ],
      );
      await stage.begin(tester);
      expect(stage.map.places, hasLength(1));
      await tester.tapAt(const Offset(180, 370));
      await tester.pumpAndSettle();
      expect(stage.map.moves.last, startsWith('fly'));
      expect(stage.map.camera.zoom, greaterThan(14));
      expect(stage.map.places, hasLength(2));
      expect(tapped, isEmpty);
    });

    testWidgets('on an empty place means this point', (tester) async {
      final stage = _Stage(items: [_person('mehmet', _here)]);
      await stage.begin(tester);
      await tester.tapAt(const Offset(60, 200));
      final there = _here.offset(400, 0);
      stage.map.click(there);
      expect(stage.taps, [there]);
      await tester.pumpAndSettle();
    });

    testWidgets('that taps twice zooms', (tester) async {
      final stage = _Stage();
      await stage.begin(tester);
      await tester.tapAt(const Offset(60, 200));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.tapAt(const Offset(64, 200));
      expect(stage.byHand, 1);
      await tester.pumpAndSettle();
    });

    testWidgets('on a small map can only tap', (tester) async {
      final stage = _Stage(gestures: false);
      await stage.begin(tester);
      await tester.dragFrom(const Offset(180, 400), const Offset(0, 80));
      expect(stage.byHand, 0);
      await tester.tapAt(const Offset(180, 400));
      await tester.pumpAndSettle();
      _expectNear(stage.taps.single, _here);
    });
  });

  group('without streets', () {
    testWidgets('it says so, and that they have come after all', (
      tester,
    ) async {
      final stage = _Stage();
      await stage.begin(tester, loads: false);
      expect(stage.controller.hasFailed.value, isFalse);
      await tester.pump(const Duration(seconds: 10));
      expect(stage.controller.hasFailed.value, isTrue);
      stage.map.loadStyle();
      await tester.pumpAndSettle();
      expect(stage.controller.hasFailed.value, isFalse);
    });

    testWidgets('it says so sooner when there is no connection', (
      tester,
    ) async {
      final stage = _Stage(isOnline: false);
      await stage.begin(tester, loads: false);
      await tester.pump(const Duration(seconds: 3));
      expect(stage.controller.hasFailed.value, isTrue);
    });
  });

  group('the copyright', () {
    final words = find.text('© OpenStreetMap');

    testWidgets('stands above the sheet and leads to its page', (tester) async {
      final stage = _Stage(isReal: false, padding: _sheet);
      await stage.begin(tester);
      final at = tester.getRect(words);
      expect(at.left, closeTo(20, 0.5));
      expect(at.bottom, closeTo(800 - 300 - 8 - 2, 0.5));
      await tester.tap(words);
      expect(stage.opened, [MapCopyright.page]);
      expectTouchable(tester);
    });

    testWidgets('begins at the right in Arabic', (tester) async {
      final stage = _Stage(isReal: false, padding: _sheet);
      await stage.begin(tester, look: Look.ar);
      expect(tester.getRect(words).right, closeTo(340, 0.5));
    });

    testWidgets('makes room for a face', (tester) async {
      final stage = _Stage(padding: _sheet);
      await stage.begin(tester);
      double seen() => tester
          .widget<AnimatedOpacity>(
            find.ancestor(of: words, matching: find.byType(AnimatedOpacity)),
          )
          .opacity;
      expect(seen(), 1);
      final below = stage.map.view(_screen).pointAt(const Offset(70, 500));
      stage.change(() => stage.items = [_person('mehmet', below)]);
      await tester.pumpAndSettle();
      expect(seen(), 0);
      await tester.tapAt(const Offset(70, 482));
      expect(stage.opened, isEmpty);
      await tester.pumpAndSettle();
    });
  });
}
