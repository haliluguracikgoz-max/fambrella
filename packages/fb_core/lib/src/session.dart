import 'package:flutter/foundation.dart';

/// Where the server is and how this phone proves who it is.
///
/// The device token comes from `POST /v1/auth/verify`. It is stored encrypted
/// by the native side; the app does not need to keep it.
@immutable
class DeviceSession {
  const DeviceSession({
    required this.apiBase,
    required this.deviceId,
    required this.deviceToken,
    required this.lang,
  });

  /// Address of the server without `/v1`, for example `https://api.example.com`.
  final String apiBase;

  final String deviceId;
  final String deviceToken;

  /// Language chosen in the app: `tr`, `en`, `fr`, `de`, `es`, `pt` or `ar`.
  final String lang;

  Map<String, String> toMap() => {
    'apiBase': apiBase,
    'deviceId': deviceId,
    'deviceToken': deviceToken,
    'lang': lang,
  };

  /// Leaves out the token, so that it cannot end up in a log.
  @override
  String toString() => 'DeviceSession($lang)';
}
