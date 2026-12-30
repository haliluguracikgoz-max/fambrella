import 'dart:io';

import 'package:clock/clock.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// A voice message that is ready to be sent.
@immutable
class Recording {
  const Recording({
    required this.id,
    required this.path,
    this.length = Duration.zero,
    this.wave = const [],
  });

  /// Of the message it becomes.
  final String id;
  final String path;
  final Duration length;

  /// See `VoiceNote.wave`.
  final List<int> wave;

  Recording copyWith({required Duration length, required List<int> wave}) =>
      Recording(id: id, path: path, length: length, wave: wave);
}

/// The voice messages this phone has recorded. They stay for some days after they were
/// sent, so that nobody has to fetch their own voice.
class Recordings {
  Recordings(this._folder);

  final Future<Directory> Function() _folder;

  static const _keep = Duration(days: 7);

  /// Where the recording of a new message goes. Throws a [FileSystemException] when the
  /// phone has no room for one.
  Future<String> place(String messageId) async {
    final folder = await _folder();
    folder.createSync(recursive: true);
    // Two minutes and a little more. The recorder itself does not say that it cannot
    // write, it only leaves nothing behind.
    final trial = File(p.join(folder.path, 'trial'))
      ..writeAsBytesSync(Uint8List(1 << 20), flush: true);
    trial.deleteSync();
    return p.join(folder.path, '$messageId.m4a');
  }

  Future<File?> find(String messageId) async {
    final file = File(p.join((await _folder()).path, '$messageId.m4a'));
    return file.existsSync() ? file : null;
  }

  /// Lets go of what was sent long ago. [waiting] are messages that were not.
  Future<void> tidy({required Set<String> waiting}) async {
    final folder = await _folder();
    if (!folder.existsSync()) return;
    final limit = clock.now().subtract(_keep);
    for (final file in folder.listSync().whereType<File>()) {
      if (waiting.contains(p.basenameWithoutExtension(file.path))) continue;
      if (file.lastModifiedSync().isBefore(limit)) file.deleteSync();
    }
  }

  Future<void> clear() async {
    final folder = await _folder();
    if (folder.existsSync()) folder.deleteSync(recursive: true);
  }
}

final recordingsProvider = Provider<Recordings>(
  (ref) => Recordings(() async {
    final support = await getApplicationSupportDirectory();
    return Directory(p.join(support.path, 'recordings'));
  }),
);
