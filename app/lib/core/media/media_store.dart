import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:path/path.dart' as p;

/// Photos and voice messages, fetched once with the person's token and then kept on
/// the phone until sign-out.
class MediaStore {
  MediaStore({
    required Future<Uint8List> Function(String url) download,
    required Future<Directory> Function() folder,
  }) : _download = download,
       _folder = folder;

  final Future<Uint8List> Function(String url) _download;
  final Future<Directory> Function() _folder;
  final _running = <String, Future<File>>{};

  /// The file behind an address of our server.
  Future<File> file(String url) =>
      _running[url] ??= _file(url).whenComplete(() => _running.remove(url));

  Future<File> _file(String url) async {
    final folder = await _folder();
    final target = File(
      p.join(folder.path, '${_name(url)}${p.extension(Uri.parse(url).path)}'),
    );
    if (target.existsSync()) return target;
    final bytes = await _download(url);
    folder.createSync(recursive: true);
    // Written aside first, so that half a file is never mistaken for a whole one.
    final part = File('${target.path}.part')..writeAsBytesSync(bytes);
    return part.renameSync(target.path);
  }

  Future<void> clear() async {
    final folder = await _folder();
    if (folder.existsSync()) folder.deleteSync(recursive: true);
  }

  /// FNV-1a, enough to tell addresses apart.
  static String _name(String url) {
    var hash = 0xcbf29ce484222325;
    for (final unit in url.codeUnits) {
      hash = (hash ^ unit) * 0x100000001b3;
    }
    return (hash & 0x7fffffffffffffff).toRadixString(16);
  }
}

/// Shows a picture out of the [MediaStore].
@immutable
class MediaImage extends ImageProvider<MediaImage> {
  const MediaImage(this.url, this.store);

  final String url;
  final MediaStore store;

  @override
  Future<MediaImage> obtainKey(ImageConfiguration configuration) =>
      SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(MediaImage key, ImageDecoderCallback decode) =>
      OneFrameImageStreamCompleter(_load(decode));

  Future<ImageInfo> _load(ImageDecoderCallback decode) async {
    final file = await store.file(url);
    final buffer = await ui.ImmutableBuffer.fromFilePath(file.path);
    final codec = await decode(buffer);
    return ImageInfo(image: (await codec.getNextFrame()).image);
  }

  @override
  bool operator ==(Object other) => other is MediaImage && other.url == url;

  @override
  int get hashCode => url.hashCode;
}
