import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// The picture of a health card on its way to another app. It lies in a folder of its
/// own, and no longer than it has to.
class CardFile {
  const CardFile({required this.folder, required this.share});

  /// Where this phone keeps what may be thrown away.
  final Future<Directory> Function() folder;
  final Future<void> Function(String path) share;

  static const _ours = 'health-card';

  /// The share sheet has a copy of its own, because the other app may still be reading
  /// when we are done.
  static const _copies = 'share_plus';

  Future<void> send(Uint8List png) async {
    final ours = Directory('${(await folder()).path}/$_ours');
    try {
      await ours.create(recursive: true);
      final file = File('${ours.path}/card.png');
      await file.writeAsBytes(png, flush: true);
      await share(file.path);
    } finally {
      await _delete(ours);
    }
  }

  /// When the app opens again, and when the person signs out.
  Future<void> forget() async {
    final path = (await folder()).path;
    await _delete(Directory('$path/$_ours'));
    await _delete(Directory('$path/$_copies'));
  }

  static Future<void> _delete(Directory directory) async {
    if (directory.existsSync()) await directory.delete(recursive: true);
  }
}

final cardFileProvider = Provider<CardFile>(
  (_) => CardFile(
    folder: getTemporaryDirectory,
    share: (path) => SharePlus.instance.share(
      ShareParams(files: [XFile(path, mimeType: 'image/png')]),
    ),
  ),
);
