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

/// How far a text message has got.
enum SosSmsState {
  /// This phone cannot send any: no SIM, no permission, or a build without
  /// them. Calling is what is left.
  none,

  /// It goes out when nobody can be told otherwise, or nobody reacts.
  waiting,
  sending,
  sent,

  /// The other phone has confirmed it.
  delivered,

  /// It did not work so far. The phone goes on trying.
  failed,
}

/// Somebody this phone writes to when the server cannot tell anybody.
@immutable
class SosSms {
  const SosSms({
    required this.name,
    required this.phone,
    required this.state,
    this.memberId,
  });

  factory SosSms.fromJson(Map<String, dynamic> json) => SosSms(
    name: json['name'] as String? ?? '',
    phone: json['phone'] as String? ?? '',
    state: SosSmsState.values.asNameMap()[json['state']] ?? SosSmsState.waiting,
    memberId: json['memberId'] as String?,
  );

  final String name;
  final String phone;
  final SosSmsState state;

  /// Null for somebody from outside the family.
  final String? memberId;
}

/// Somebody in the family whose phone the server has tried and not reached.
@immutable
class SosUnreached {
  const SosUnreached({required this.memberId, required this.name, this.phone});

  factory SosUnreached.fromJson(Map<String, dynamic> json) => SosUnreached(
    memberId: json['memberId'] as String,
    name: json['name'] as String? ?? '',
    phone: json['phone'] as String?,
  );

  final String memberId;
  final String name;
  final String? phone;
}

/// The SOS that is running from this phone. Everything in it comes from the
/// phone itself, so it is there without a server and without the family.
@immutable
class SosProgress {
  const SosProgress({
    required this.id,
    required this.kind,
    required this.stage,
    this.startedAt,
    this.sms = const [],
    this.reached = const [],
    this.seen = const [],
    this.coming = const [],
    this.near = const [],
    this.unreached = const [],
  });

  factory SosProgress.fromJson(Map<String, dynamic> json) => SosProgress(
    id: json['id'] as String,
    kind: SosKind.values.asNameMap()[json['kind']] ?? SosKind.sos,
    stage: SosStage.values.asNameMap()[json['stage']] ?? SosStage.sending,
    startedAt: DateTime.tryParse(json['startedAt'] as String? ?? ''),
    sms: [
      for (final e in json['sms'] as List<dynamic>? ?? const [])
        SosSms.fromJson(e as Map<String, dynamic>),
    ],
    reached: _texts(json['reached']),
    seen: _texts(json['seen']),
    coming: _texts(json['coming']),
    near: _texts(json['near']),
    unreached: [
      for (final e in json['unreached'] as List<dynamic>? ?? const [])
        SosUnreached.fromJson(e as Map<String, dynamic>),
    ],
  );

  final String id;
  final SosKind kind;
  final SosStage stage;

  /// When the person asked for help, on the server's clock. A phone always
  /// sends it.
  final DateTime? startedAt;

  /// Everybody this phone will write to if it has to, from the first moment
  /// on. After the end only those it has written to.
  final List<SosSms> sms;

  /// Member ids whose phones have confirmed the alert. Whoever has seen it is
  /// in here too, and whoever is coming is in all three lists.
  final List<String> reached;

  /// Member ids who have opened it or answered.
  final List<String> seen;

  /// Member ids who said that they are coming.
  final List<String> coming;

  /// Member ids who are close by during a silent SOS, as the server last said.
  /// Their phones were told without a sound, because the danger may stand next
  /// to them, too, and this phone writes them no message.
  final List<String> near;

  /// Those the server has tried and not reached. Empty for as long as the
  /// server itself is not reached; then [sms] says who can be called.
  final List<SosUnreached> unreached;

  static List<String> _texts(Object? list) => [
    for (final e in list as List<dynamic>? ?? const []) e as String,
  ];
}

/// What came of asking for the phone's own lock.
enum OwnerCheck {
  /// It was the owner.
  ok,

  /// Somebody went back, or could not open it.
  cancelled,

  /// The phone has no lock, so nobody could be asked.
  noLock,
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

  /// Says that the app shows its own SOS button to hold, or no longer does.
  /// While it does, no card of somebody else opens above it: their alert lies
  /// in the notifications and is quieter. An SOS that runs needs no word.
  Future<void> sosPage({required bool isOpen}) =>
      _methods.invokeMethod<void>('sosPage', isOpen);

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

  /// Asks for the phone's own lock (finger, face or code), so that nobody else
  /// can end an SOS or stop the protection.
  Future<OwnerCheck> confirmOwner() async =>
      OwnerCheck.values.asNameMap()[await _methods.invokeMethod<String>(
        'confirmOwner',
      )] ??
      OwnerCheck.cancelled;

  /// Starts the countdown after a suspected crash. A drill alerts nobody.
  Future<void> startCrashCountdown({bool drill = false}) =>
      _methods.invokeMethod<void>('startCrashCountdown', drill);
}
