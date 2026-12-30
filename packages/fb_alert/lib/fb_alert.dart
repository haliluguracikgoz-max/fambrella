/// Siren, SOS and emergency calls, as the app sees them. The work itself is
/// done natively, also while the app is closed.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// What kind of SOS the person starts. The third kind, `crash`, is started by
/// the native crash detection only.
enum SosKind { sos, silent, crash }

/// How far an SOS has come.
enum SosStage {
  /// On its way to the server.
  sending,

  /// The server has it and is telling the family.
  sent,

  /// It is over.
  ended,
}

/// An SMS that went out because the internet did not work or somebody could
/// not be reached.
@immutable
class SosSms {
  const SosSms({required this.name, required this.sent});

  factory SosSms.fromJson(Map<String, dynamic> json) =>
      SosSms(name: json['name'] as String? ?? '', sent: json['sent'] as bool?);

  final String name;

  /// True when it was sent, false when it failed, null while it is on its way.
  final bool? sent;
}

/// The SOS that is running from this phone.
@immutable
class SosProgress {
  const SosProgress({
    required this.id,
    required this.kind,
    required this.stage,
    this.sms = const [],
    this.reached = const [],
    this.coming = const [],
  });

  factory SosProgress.fromJson(Map<String, dynamic> json) => SosProgress(
    id: json['id'] as String,
    kind: SosKind.values.asNameMap()[json['kind']] ?? SosKind.sos,
    stage: SosStage.values.asNameMap()[json['stage']] ?? SosStage.sending,
    sms: [
      for (final e in json['sms'] as List<dynamic>? ?? const [])
        SosSms.fromJson(e as Map<String, dynamic>),
    ],
    reached: _texts(json['reached']),
    coming: _texts(json['coming']),
  );

  final String id;
  final SosKind kind;
  final SosStage stage;
  final List<SosSms> sms;

  /// Member ids whose phones have confirmed the alert.
  final List<String> reached;

  /// Member ids who said that they are coming.
  final List<String> coming;

  static List<String> _texts(Object? list) => [
    for (final e in list as List<dynamic>? ?? const []) e as String,
  ];
}

/// The native alerts. See `docs/NATIVE.md`.
class FbAlert {
  FbAlert._();

  static final FbAlert instance = FbAlert._();

  static const _methods = MethodChannel('online.fambrella/alert');
  static const _stream = EventChannel('online.fambrella/alert/sos');

  /// Starts an SOS and returns its id at once. Works offline.
  Future<String> startSos({required SosKind kind, String? note}) async =>
      (await _methods.invokeMethod<String>('startSos', {
        'kind': kind.name,
        'note': note,
      }))!;

  /// Ends an SOS of this phone.
  Future<void> endSos(String id, {required bool mistake}) =>
      _methods.invokeMethod<void>('endSos', {'id': id, 'mistake': mistake});

  /// The SOS that is running from this phone, or null.
  late final Stream<SosProgress?> sos = _stream.receiveBroadcastStream().map(
    (e) => e == null
        ? null
        : SosProgress.fromJson(jsonDecode(e as String) as Map<String, dynamic>),
  );

  /// Plays the siren for a moment, so that the person can hear that it works.
  Future<void> testSiren({Duration length = const Duration(seconds: 3)}) =>
      _methods.invokeMethod<void>('testSiren', length.inMilliseconds);

  /// Stops every sound of this library.
  Future<void> stopSound() => _methods.invokeMethod<void>('stopSound');

  /// The emergency number of the country the phone is in, `112` if unknown.
  Future<String> emergencyNumber() async =>
      (await _methods.invokeMethod<String>('emergencyNumber'))!;

  /// Opens the dialler with the emergency number.
  Future<void> dialEmergency() => _methods.invokeMethod<void>('dialEmergency');

  /// Starts the countdown after a suspected crash. A drill alerts nobody.
  Future<void> startCrashCountdown({bool drill = false}) =>
      _methods.invokeMethod<void>('startCrashCountdown', drill);
}
