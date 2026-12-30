import 'package:flutter/foundation.dart';

/// Why there is no connection to the server.
enum LinkReason {
  signedOut,
  starting,

  /// The phone has no network at all.
  noNetwork,

  /// There is a network, but the server does not answer.
  unreachable,

  /// The server went quiet; a new connection is being made.
  silent,

  /// The server restarts and will be back in a moment.
  restarting,

  /// Another phone uses the same device session.
  replaced,

  /// The server does not accept this device any more.
  refused,

  /// The person has stopped the protection.
  paused,
}

/// The permanent connection to the server. While it is down, no siren rings.
@immutable
class LinkState {
  const LinkState({
    required this.connected,
    required this.since,
    this.reason,
    this.heardAt,
  });

  factory LinkState.fromJson(Map<String, dynamic> json) => LinkState(
    connected: json['connected'] == true,
    since: _time(json['since']) ?? DateTime.now(),
    reason: LinkReason.values.asNameMap()[json['reason']],
    heardAt: _time(json['heardAt']),
  );

  final bool connected;

  /// Since when it is like this.
  final DateTime since;

  /// Why there is no connection. Null while connected.
  final LinkReason? reason;

  /// When the server was last heard.
  final DateTime? heardAt;

  @override
  bool operator ==(Object other) =>
      other is LinkState &&
      other.connected == connected &&
      other.since == since &&
      other.reason == reason &&
      other.heardAt == heardAt;

  @override
  int get hashCode => Object.hash(connected, since, reason, heardAt);

  @override
  String toString() => connected
      ? 'LinkState(connected since $since)'
      : 'LinkState(${reason?.name} since $since)';
}

/// One line of the connection diary: times and reasons, nothing personal.
@immutable
class LinkDiaryEntry {
  const LinkDiaryEntry({required this.at, required this.event, this.detail});

  factory LinkDiaryEntry.fromJson(Map<String, dynamic> json) => LinkDiaryEntry(
    at: _time(json['at']) ?? DateTime.fromMillisecondsSinceEpoch(0),
    event: json['event'] as String? ?? '',
    detail: json['detail'] as String?,
  );

  final DateTime at;

  /// `connected`, `dropped`, `started`, `refused`, …
  final String event;
  final String? detail;

  @override
  String toString() =>
      '$at $event${detail == null || detail!.isEmpty ? '' : ' ($detail)'}';
}

DateTime? _time(Object? value) =>
    value is String ? DateTime.tryParse(value)?.toLocal() : null;
