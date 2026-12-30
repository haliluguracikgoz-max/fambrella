import 'package:flutter/foundation.dart';

import 'guards.dart';

/// Something the native side tells the app while it is open.
@immutable
sealed class FbEvent {
  const FbEvent();
}

/// A message from the server arrived. The native side has already shown it.
final class EnvelopeReceived extends FbEvent {
  const EnvelopeReceived(this.envelope);

  /// The envelope as in `docs/api/device.md`.
  final Map<String, dynamic> envelope;

  String get type => envelope['type'] as String? ?? '';

  @override
  String toString() => 'EnvelopeReceived($type)';
}

/// A notification, widget or website link was opened while the app is running.
final class LinkOpened extends FbEvent {
  const LinkOpened(this.link);

  /// A path such as `/sos/…`.
  final String link;

  @override
  String toString() => 'LinkOpened($link)';
}

/// The person changed a permission or a setting.
final class ProtectionChanged extends FbEvent {
  const ProtectionChanged(this.protection);

  final Map<Guard, GuardState> protection;

  @override
  String toString() => 'ProtectionChanged($protection)';
}

/// The server does not accept this device any more, for example because an
/// admin removed it. The native side has stopped; the app should sign out.
final class SessionRevoked extends FbEvent {
  const SessionRevoked();

  @override
  String toString() => 'SessionRevoked()';
}
