import 'dart:ui' as ui;

import 'package:fambrella/core/ui/fb_avatar.dart';
import 'package:flutter/widgets.dart';

/// The photos of the people on a map, ready to be drawn. Asks to be [_onChanged] when one
/// has arrived.
class MapPhotos {
  MapPhotos(this._onChanged);

  final VoidCallback _onChanged;
  final _photos = <String, _Photo>{};

  ui.Image? of(String url) => _photos[url]?.image?.image;

  /// From now on only [urls] are needed.
  void want(BuildContext context, Set<String> urls) {
    _photos.removeWhere((url, photo) {
      if (urls.contains(url)) return false;
      photo.dispose();
      return true;
    });
    for (final url in urls) {
      if (_photos.containsKey(url)) continue;
      final provider = FbPhotos.maybe(context, url);
      if (provider == null) continue;
      _photos[url] = _Photo(
        provider.resolve(createLocalImageConfiguration(context)),
        _onChanged,
      );
    }
  }

  void dispose() {
    for (final photo in _photos.values) {
      photo.dispose();
    }
    _photos.clear();
  }
}

class _Photo {
  _Photo(this._stream, this._onChanged) {
    _stream.addListener(_listener);
  }

  final ImageStream _stream;
  final VoidCallback _onChanged;
  ImageInfo? image;

  // Without the photo there is the first letter.
  late final _listener = ImageStreamListener(_arrived, onError: (_, _) {});

  // ignore: avoid_positional_boolean_parameters
  void _arrived(ImageInfo info, bool isAtOnce) {
    image?.dispose();
    image = info;
    if (!isAtOnce) _onChanged();
  }

  void dispose() {
    _stream.removeListener(_listener);
    image?.dispose();
    image = null;
  }
}
