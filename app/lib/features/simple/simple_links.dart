import 'package:fambrella/modules/modules.dart';

/// The pages behind the large tiles. `gate` leads the ordinary addresses here.
abstract final class SimpleLinks {
  static const call = '${Links.simple}/call';
  static const meds = '${Links.simple}/meds';
  static const health = '${Links.simple}${Links.health}';

  /// Without an [id] the page finds the conversation that matters most.
  static String chat([String? id]) =>
      id == null ? '${Links.simple}/chat' : '${Links.simple}/chat/$id';
}
