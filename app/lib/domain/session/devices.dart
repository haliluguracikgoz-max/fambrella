import 'package:fambrella/core/api/cached_read.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

enum DeviceKind { phone, tablet }

/// A phone or tablet this person is signed in on.
@immutable
class Device {
  const Device({
    required this.id,
    required this.kind,
    required this.platform,
    required this.model,
    required this.appVersion,
    required this.signedInAt,
    required this.isCurrent,
    required this.isMain,
    this.lastSeenAt,
  });

  factory Device.fromJson(Json json) => Device(
    id: json.str('id'),
    kind: json.choice('kind', DeviceKind.values, or: DeviceKind.phone),
    platform: json.str('platform'),
    model: json.str('model'),
    appVersion: json.str('appVersion'),
    signedInAt: json.time('signedInAt'),
    lastSeenAt: json.timeOrNull('lastSeenAt'),
    isCurrent: json.flag('current'),
    isMain: json.flag('main'),
  );

  final String id;
  final DeviceKind kind;

  /// `android` or `ios`.
  final String platform;
  final String model;
  final String appVersion;
  final DateTime signedInAt;
  final DateTime? lastSeenAt;

  /// The one in the hand.
  final bool isCurrent;

  /// Position, battery and signs of life of the person come from this one.
  final bool isMain;
}

final devicesProvider = cachedRead<List<Device>>(
  request: (ref) => const ReadRequest('/me/devices'),
  decode: (json) => readList(json, Device.fromJson),
);
