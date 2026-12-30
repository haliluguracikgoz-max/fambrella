import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

final fileSharingProvider = Provider<FileSharing>((_) => const FileSharing());

/// Hands a file to another app, through the share sheet of the phone.
class FileSharing {
  const FileSharing();

  Future<void> share(
    Uint8List bytes, {
    required String name,
    required String mimeType,
  }) async {
    final folder = await getTemporaryDirectory();
    final file = File(p.join(folder.path, name))..writeAsBytesSync(bytes);
    try {
      await SharePlus.instance.share(
        ShareParams(files: [XFile(file.path, mimeType: mimeType)]),
      );
    } finally {
      file.deleteSync();
    }
  }

  /// On Android the plugin keeps a copy, because the other app may read it later. It goes
  /// with everything else when the person signs out.
  Future<void> clear() async {
    final folder = await getTemporaryDirectory();
    final copies = Directory(p.join(folder.path, 'share_plus'));
    if (copies.existsSync()) copies.deleteSync(recursive: true);
  }
}
