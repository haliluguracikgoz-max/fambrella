import 'package:fambrella/core/native/native.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;

/// Forgets the pieces of the map that the phone has kept: they tell where a family lives.
Future<void> forgetMaps() => quietly(() async => ml.clearAmbientCache());
