import 'package:fambrella/modules/modules.dart';

import 'app.dart';

/// The answer to `GET /families/yilmaz/members/kemal/protection`.
Json protectionJson({
  Map<String, String> guards = const {},
  bool isConnected = true,
  Duration? seen = Duration.zero,
  bool hasReported = true,
  bool isOff = false,
}) => {
  'off': isOff,
  'reportedAt': hasReported ? ago(const Duration(minutes: 5)) : null,
  'guards': !hasReported || isOff
      ? const <String, dynamic>{}
      : {for (final guard in Guard.values) guard.name: 'ok', ...guards},
  'link': {
    'connected': isConnected && !isOff,
    'lastSeenAt': seen == null ? null : ago(seen),
  },
};
