import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The colours of the native map at [points], one list for every map of [size] that is
/// on the screen, all in real pixels. Null when nobody can say.
typedef ReadMap =
    Future<List<List<int>>?> Function(Size size, List<Offset> points);

final readMapProvider = Provider<ReadMap>((_) => _read);

/// Whether this phone draws the faces that are part of the native map. It draws streets
/// and circles in any case, but there are graphics drivers that leave out every icon and
/// every name without a word, and nobody may vanish from the map.
///
/// So one marker in a colour no map has goes the same way as the faces, hidden below
/// the picture for waiting, and is looked for on the screen. What was found out counts
/// until the app ends: it lies in the phone, not in the map.
class MapProof {
  /// Null as long as no map has given an answer.
  bool? draws;

  static const image = 'fb-proof';
  static const color = Color(0xFFFF00C8);

  /// How wide [bytes] are, in real pixels.
  static const width = 64.0;

  /// A square of [color].
  static final bytes = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAQMAAACQp+OdAAAABlBMVEX/AMgAAADyWtTqAAAAD0lEQVR42mNgGAWjgHwAAAJAAAHgTR1EAAAAAElFTkSuQmCC',
  );

  /// Where to look for a square in the middle of a map of [size].
  static List<Offset> pointsIn(Size size) {
    final middle = size.center(Offset.zero);
    const step = width / 4;
    return [
      middle,
      middle + const Offset(step, 0),
      middle - const Offset(step, 0),
      middle + const Offset(0, step),
      middle - const Offset(0, step),
    ];
  }

  /// Whether one of the maps shows the square.
  static bool isSeen(List<List<int>> maps) =>
      maps.any((colors) => colors.isNotEmpty && colors.every(_isIt));

  static bool _isIt(int argb) {
    int part(int shift) => argb >> shift & 0xFF;
    return part(16) > 200 && part(8) < 60 && part(0) > 140 && part(0) < 240;
  }
}

final mapProofProvider = Provider<MapProof>((_) => MapProof());

const _channel = MethodChannel('fambrella/map');

Future<List<List<int>>?> _read(Size size, List<Offset> points) async {
  try {
    final maps = await _channel.invokeListMethod<Int32List>('read', {
      'width': size.width.round(),
      'height': size.height.round(),
      'points': Int32List.fromList([
        for (final point in points) ...[point.dx.round(), point.dy.round()],
      ]),
    });
    return maps == null || maps.isEmpty ? null : maps;
  } on PlatformException {
    return null;
  } on MissingPluginException {
    return null;
  }
}
