import 'package:clock/clock.dart';
import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/modules/modules.dart';

/// Hands everything we know about the person to another app, as one file. Photos and
/// voice messages are linked in it.
Future<void> shareMyData(WidgetRef ref) async {
  final sharing = ref.read(fileSharingProvider);
  final bytes = await ref.read(apiProvider).bytes('/v1/me/export');
  await sharing.share(
    bytes,
    name: 'fambrella-${dayToJson(clock.now())}.json',
    mimeType: 'application/json',
  );
}
