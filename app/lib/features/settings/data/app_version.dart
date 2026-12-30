import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/modules/modules.dart';

/// "1.0.0"
final appVersionProvider = Provider.autoDispose<String?>(
  (ref) => ref.watch(deviceInfoProvider).valueOrNull?.strOrNull('appVersion'),
);
