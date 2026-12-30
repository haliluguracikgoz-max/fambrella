import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/modules/modules.dart';

const supportAddress = 'support@fambrella.online';

/// Opens a mail to us. The versions are all it says by itself: nothing about the person
/// or the phone. False when there is no app for mails.
Future<bool> writeToSupport(WidgetRef ref, {required String subject}) async {
  final device = await ref.read(deviceInfoProvider.future);
  final system = device.str('platform') == 'ios' ? 'iOS' : 'Android';
  final versions =
      'Fambrella ${device.str('appVersion')}, '
      '$system ${device.str('osVersion')}';
  return ref.read(openOutsideProvider)(
    Uri(
      scheme: 'mailto',
      path: supportAddress,
      // Uri.queryParameters would write a "+" for every space, and mail apps show it.
      query:
          'subject=${Uri.encodeComponent(subject)}'
          '&body=${Uri.encodeComponent('\n\n\n$versions')}',
    ),
  );
}
