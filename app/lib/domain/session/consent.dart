import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

/// What a person is asked to agree to.
enum ConsentKind {
  terms('2026-12-30'),

  /// Storing medicines, the health card and the mood.
  health('2026-12-30');

  const ConsentKind(this.version);

  /// The date above the text on the website. A new text gets a new date.
  final String version;
}

/// A yes, and which text it was for.
@immutable
class Consent {
  const Consent({required this.version, required this.at});

  factory Consent.fromJson(Json json) =>
      Consent(version: json.str('version'), at: json.time('at'));

  final String version;
  final DateTime at;

  Json toJson() => {'version': version, 'at': timeToJson(at)};
}
