import 'package:fambrella/core/l10n/l10n.dart';
import 'package:flutter/foundation.dart';

/// What can go wrong with a call, as named in `docs/api/core.md`, plus the two
/// things that happen before the server is reached.
enum ApiErrorCode {
  offline(null),
  timeout(null),
  invalidRequest('invalid_request'),
  unauthorized('unauthorized'),
  forbidden('forbidden'),
  notFound('not_found'),
  conflict('conflict'),
  gone('gone'),
  codeInvalid('code_invalid'),
  codeExpired('code_expired'),
  inviteInvalid('invite_invalid'),

  /// Neither the trial nor the subscription lasts any longer.
  licenceRequired('licence_required'),
  rateLimited('rate_limited'),
  mailUnavailable('mail_unavailable'),
  internal('internal'),
  unknown(null);

  const ApiErrorCode(this.wire);

  final String? wire;

  static ApiErrorCode parse(String? wire, int? status) {
    for (final code in values) {
      if (code.wire != null && code.wire == wire) return code;
    }
    return switch (status) {
      400 => invalidRequest,
      401 => unauthorized,
      402 => licenceRequired,
      403 => forbidden,
      404 => notFound,
      409 => conflict,
      410 => gone,
      429 => rateLimited,
      final s? when s >= 500 => internal,
      _ => unknown,
    };
  }
}

/// The one error every call throws.
@immutable
class ApiError implements Exception {
  const ApiError(
    this.code, {
    this.status,
    this.message,
    this.details = const {},
  });

  /// No answer of our server: no network, but also the page of a hotel Wi-Fi, a
  /// certificate that is not ours, or the host's own 404 while the server restarts.
  const ApiError.offline() : this(ApiErrorCode.offline);

  final ApiErrorCode code;

  /// Only set when our server itself said no.
  final int? status;

  /// Written by the server in the person's language and fit to show.
  final String? message;
  final Map<String, dynamic> details;

  /// Nothing reached the server, or no answer came back.
  bool get isOffline =>
      code == ApiErrorCode.offline || code == ApiErrorCode.timeout;

  /// The thing does not exist any more, or we may not see it.
  bool get isGone => code == ApiErrorCode.notFound || code == ApiErrorCode.gone;

  /// Trying the same thing again later can work.
  bool get isTemporary =>
      isOffline ||
      code == ApiErrorCode.rateLimited ||
      code == ApiErrorCode.internal ||
      code == ApiErrorCode.mailUnavailable ||
      status == 408 ||
      status == 425;

  Duration? get retryAfter => switch (details['retryAfterSec']) {
    final num seconds => Duration(seconds: seconds.ceil()),
    _ => null,
  };

  /// What to tell the person.
  String text(L10n l10n) => switch (code) {
    ApiErrorCode.offline => l10n.coreOfflineTitle,
    ApiErrorCode.timeout => l10n.coreErrorSlow,
    _ => message ?? l10n.coreErrorBody,
  };

  @override
  String toString() => 'ApiError(${code.name}, $status)';
}
