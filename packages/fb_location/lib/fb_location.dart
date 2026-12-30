/// Where this phone is, as the app sees it. The work itself is done natively,
/// also while the app is closed.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// A position as in `docs/api/device.md`.
@immutable
class LocPoint {
  const LocPoint({
    required this.at,
    required this.lat,
    required this.lng,
    required this.accuracy,
    required this.source,
    this.speed,
    this.heading,
    this.altitude,
    this.motion = 'unknown',
    this.mock = false,
  });

  factory LocPoint.fromJson(Map<String, dynamic> json) => LocPoint(
    at: DateTime.parse(json['at'] as String).toLocal(),
    lat: (json['lat'] as num).toDouble(),
    lng: (json['lng'] as num).toDouble(),
    accuracy: (json['accuracy'] as num?)?.toDouble() ?? 0,
    speed: (json['speed'] as num?)?.toDouble(),
    heading: (json['heading'] as num?)?.toDouble(),
    altitude: (json['altitude'] as num?)?.toDouble(),
    motion: json['motion'] as String? ?? 'unknown',
    source: json['source'] as String? ?? 'manual',
    mock: json['mock'] == true,
  );

  final DateTime at;
  final double lat;
  final double lng;

  /// Radius in metres in which the phone is with a probability of 68 %.
  final double accuracy;
  final double? speed;
  final double? heading;
  final double? altitude;

  /// `still`, `walking`, `vehicle` or `unknown`.
  final String motion;

  /// `live`, `moving`, `still`, `geofence`, `sos` or `manual`.
  final String source;
  final bool mock;

  /// Leaves out the position, so that it cannot end up in a log.
  @override
  String toString() => 'LocPoint($source)';
}

/// What the location service is doing.
enum TrackingMode {
  /// Nobody shares anything.
  off,
  still,
  moving,

  /// Somebody is looking, or an emergency is running.
  live,

  /// It should run but cannot; see [TrackingState.reason].
  paused,
}

/// Why location is paused.
enum PauseReason {
  /// The permission is missing.
  permission,

  /// It is only allowed while the app is open.
  backgroundPermission,

  /// Location is switched off in the phone.
  locationOff,

  /// Android did not let the service run.
  service,
}

/// The state of location sharing on this phone.
@immutable
class TrackingState {
  const TrackingState(this.mode, {this.reason, this.approximate = false});

  factory TrackingState.fromJson(Map<String, dynamic> json) => TrackingState(
    TrackingMode.values.asNameMap()[json['mode']] ?? TrackingMode.off,
    reason: PauseReason.values.asNameMap()[json['reason']],
    approximate: json['approximate'] == true,
  );

  final TrackingMode mode;
  final PauseReason? reason;

  /// Android gives the app only the approximate location. Then a place is
  /// known to within some kilometres, and arrivals are not noticed.
  final bool approximate;

  @override
  bool operator ==(Object other) =>
      other is TrackingState &&
      other.mode == mode &&
      other.reason == reason &&
      other.approximate == approximate;

  @override
  int get hashCode => Object.hash(mode, reason, approximate);

  @override
  String toString() =>
      'TrackingState(${mode.name}${reason == null ? '' : ', ${reason!.name}'})';
}

/// The native location worker. See `docs/NATIVE.md`.
class FbLocation {
  FbLocation._();

  static final FbLocation instance = FbLocation._();

  static const _methods = MethodChannel('online.fambrella/location');
  static const _stream = EventChannel('online.fambrella/location/state');

  /// Applies the current configuration now.
  Future<void> refresh() => _methods.invokeMethod<void>('refresh');

  /// One fresh position for the screens, or null when there is none in time.
  Future<LocPoint?> current({
    Duration timeout = const Duration(seconds: 10),
  }) async {
    final text = await _methods.invokeMethod<String>(
      'current',
      timeout.inMilliseconds,
    );
    return text == null
        ? null
        : LocPoint.fromJson(jsonDecode(text) as Map<String, dynamic>);
  }

  /// What the worker is doing. Starts with the present state.
  late final Stream<TrackingState> state = _stream.receiveBroadcastStream().map(
    (e) =>
        TrackingState.fromJson(jsonDecode(e as String) as Map<String, dynamic>),
  );
}
