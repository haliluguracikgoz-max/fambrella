import 'package:fambrella/core/api/api_error.dart';
import 'package:flutter/foundation.dart';

/// An answer of the server with its age. Every screen opens with the last one, also
/// without internet.
@immutable
class Cached<T> {
  const Cached(this.value, {required this.at, this.problem});

  final T value;

  /// When the server gave this answer.
  final DateTime at;

  /// Why the latest refresh did not work. [value] is then the earlier answer.
  final ApiError? problem;

  bool get isOffline => problem?.isOffline ?? false;

  Cached<T> withProblem(ApiError problem) =>
      Cached(value, at: at, problem: problem);

  Cached<T> withValue(T value) => Cached(value, at: at, problem: problem);
}
