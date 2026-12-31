import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:fambrella/core/api/api_error.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:path/path.dart' as p;

/// Photos and voice messages, fetched once with the person's token and then kept on
/// the phone until sign-out.
class MediaStore {
  MediaStore({
    required Future<Uint8List> Function(String url) download,
    required Future<Directory> Function() folder,
    Future<void>? Function()? networkBack,
  }) : _download = download,
       _folder = folder,
       _networkBack = networkBack;

  final Future<Uint8List> Function(String url) _download;
  final Future<Directory> Function() _folder;
  final Future<void>? Function()? _networkBack;
  final _running = <String, Future<File>>{};

  /// The file behind an address of our server, which begins with `/v1/` or is a whole one.
  /// [ending] is for those whose address does not say what they are: iPhones play nothing
  /// without one.
  Future<File> file(String url, {String? ending}) =>
      _running[url] ??= _file(url, ending).whenComplete(() {
        // Without a word about it to `whenComplete`: it would wait for itself.
        unawaited(_running.remove(url));
      });

  /// The same for a picture on a page that stays open: without internet it comes as soon
  /// as the phone has it again.
  Future<File> _fileWhenOnline(String url) async {
    while (true) {
      try {
        return await file(url);
      } on ApiError catch (e) {
        final back = e.isOffline ? _networkBack?.call() : null;
        if (back == null) rethrow;
        await back;
      }
    }
  }

  Future<File> _file(String url, String? ending) async {
    final folder = await _folder();
    final end = ending ?? p.extension(Uri.parse(url).path);
    final target = File(p.join(folder.path, '${_name(url)}$end'));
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

  /// What follows the `?` changes twice a week, the file behind the address never does.
  /// FNV-1a is enough to tell files apart.
  static String _name(String url) {
    var hash = 0xcbf29ce484222325;
    for (final unit in url.split('?').first.codeUnits) {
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
    try {
      final file = await store._fileWhenOnline(url);
      final buffer = await ui.ImmutableBuffer.fromFilePath(file.path);
      final codec = await decode(buffer);
      return ImageInfo(image: (await codec.getNextFrame()).image);
    } on Object {
      // Flutter would keep the failure for as long as the app runs.
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(this));
      rethrow;
    }
  }

  @override
  bool operator ==(Object other) => other is MediaImage && other.url == url;

  @override
  int get hashCode => url.hashCode;
}
