import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:url_launcher/url_launcher.dart';

const supportAddress = 'support@fambrella.online';

/// Hands an address to the app of the phone that is made for it. False when there is none.
final openOutsideProvider = Provider<Future<bool> Function(Uri uri)>(
  (_) =>
      (uri) => launchUrl(uri, mode: LaunchMode.externalApplication),
);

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
