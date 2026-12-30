import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

/// Where the client gets its access token. Implemented by the session.
abstract interface class TokenSource {
  String? get accessToken;
  DateTime? get accessExpiresAt;

  /// Exchanges the refresh token and returns the new access token, or null when the
  /// server says that the session is over. Throws [ApiError] when offline.
  Future<String?> refresh();
}

/// All HTTP traffic of the screens.
///
/// Paths are relative to `/v1`. Answers are decoded JSON: a [Json], a list or null.
/// Every failure is an [ApiError]. An expired token is renewed once, also when ten
/// calls notice it at the same moment.
class ApiClient {
  ApiClient({
    required Uri base,
    required TokenSource tokens,
    required String Function() language,
    Dio? dio,
  }) : _tokens = tokens,
       _language = language,
       _base = base,
       _dio = dio ?? Dio() {
    _dio.options
      ..baseUrl = '$base/v1'
      ..connectTimeout = const Duration(seconds: 10)
      ..sendTimeout = const Duration(seconds: 30)
      ..receiveTimeout = const Duration(seconds: 20)
      ..validateStatus = (status) =>
          status != null && status >= 200 && status < 300;
  }

  final Dio _dio;
  final Uri _base;
  final TokenSource _tokens;
  final String Function() _language;
  final _refusals = StreamController<void>.broadcast();
  Future<String?>? _refreshing;

  /// The server has said that the licence of the person has ended.
  Stream<void> get refusals => _refusals.stream;

  Future<Object?> get(String path, {Map<String, Object?>? query}) =>
      _send('GET', path, query: query);

  Future<Object?> post(String path, [Object? body]) =>
      _send('POST', path, body: body);

  Future<Object?> put(String path, [Object? body]) =>
      _send('PUT', path, body: body);

  Future<Object?> patch(String path, [Object? body]) =>
      _send('PATCH', path, body: body);

  Future<Object?> delete(String path, [Object? body]) =>
      _send('DELETE', path, body: body);

  Future<Object?> request(String method, String path, {Object? body}) =>
      _send(method, path, body: body);

  /// How long somebody waits for an answer to something urgent.
  static const nowLimit = Duration(seconds: 8);

  /// For what has to happen now or not at all: "Yardım lazım", a siren, a question, a
  /// safety timer, a trip.
  ///
  /// One try, an answer within [limit], and never the outbox: a siren that rings an hour
  /// later is worse than none. When it throws, say at once that it did **not** happen,
  /// and what else the person can do. Send an `id` made on this phone, so that pressing
  /// again is safe when only the answer was lost.
  Future<Object?> sendNow(
    String method,
    String path, {
    Object? body,
    Duration limit = nowLimit,
  }) async {
    final cancel = CancelToken();
    try {
      return await _send(
        method,
        path,
        body: body,
        cancel: cancel,
      ).timeout(limit);
    } on TimeoutException {
      cancel.cancel();
      throw const ApiError(ApiErrorCode.timeout);
    }
  }

  /// Without an access token: asking for a code, looking at an invitation.
  Future<Object?> public(String method, String path, {Object? body}) =>
      _send(method, path, body: body, signedIn: false);

  /// Sends a file as multipart, for photos and voice messages.
  Future<Object?> upload(
    String path,
    File file, {
    String method = 'POST',
    String field = 'file',
    Map<String, String> fields = const {},
    void Function(double part)? onProgress,
  }) => _send(
    method,
    path,
    form: () async => FormData.fromMap({
      ...fields,
      field: await MultipartFile.fromFile(file.path),
    }),
    onProgress: onProgress,
  );

  /// A file behind an address of our server, for example a photo.
  Future<Uint8List> bytes(String url) async {
    final data = await _send('GET', resolve(url).toString(), binary: true);
    return Uint8List.fromList(data! as List<int>);
  }

  /// Media addresses may be relative to the server.
  Uri resolve(String url) => _base.resolve(url);

  /// A token that is good for the next half minute, for the live connection.
  Future<String?> freshToken({bool force = false}) async {
    final token = _tokens.accessToken;
    if (token == null) return null;
    final expires = _tokens.accessExpiresAt;
    final soon = clock.now().add(const Duration(seconds: 30));
    if (!force && (expires == null || expires.isAfter(soon))) return token;
    return _refresh(instead: token);
  }

  Future<Object?> _send(
    String method,
    String path, {
    Map<String, Object?>? query,
    Object? body,
    Future<FormData> Function()? form,
    bool signedIn = true,
    bool binary = false,
    bool isRetry = false,
    CancelToken? cancel,
    void Function(double part)? onProgress,
  }) async {
    final token = signedIn ? await freshToken() : null;
    if (signedIn && token == null) {
      throw const ApiError(ApiErrorCode.unauthorized, status: 401);
    }
    try {
      final response = await _dio.request<Object?>(
        path,
        data: form == null ? body : await form(),
        queryParameters: {
          for (final MapEntry(:key, :value) in (query ?? const {}).entries)
            key: ?value,
        },
        options: Options(
          method: method,
          responseType: binary ? ResponseType.bytes : ResponseType.json,
          headers: {
            'Accept-Language': _language(),
            if (token != null && _isOurs(path))
              'Authorization': 'Bearer $token',
          },
        ),
        cancelToken: cancel,
        onSendProgress: onProgress == null
            ? null
            : (sent, total) => onProgress(total <= 0 ? 0 : sent / total),
      );
      if (response.statusCode == HttpStatus.noContent) return null;
      final data = response.data;
      final type = response.headers.value(Headers.contentTypeHeader) ?? '';
      // We answer with JSON or a file. A text is the page of a hotel Wi-Fi, and nothing
      // has arrived where it should.
      if (data is String || binary && type.startsWith('text/')) {
        throw const ApiError.offline();
      }
      return data;
    } on DioException catch (e) {
      final error = _toApiError(e);
      if (error.code == ApiErrorCode.licenceRequired) _refusals.add(null);
      final expired = error.status == 401 && token != null && !isRetry;
      if (!expired) throw error;
      if (await _refresh(instead: token) == null) throw error;
      return _send(
        method,
        path,
        query: query,
        body: body,
        form: form,
        binary: binary,
        isRetry: true,
        cancel: cancel,
        onProgress: onProgress,
      );
    }
  }

  /// Never hand the token to another server.
  bool _isOurs(String path) {
    final uri = Uri.tryParse(path);
    return uri == null || !uri.hasAuthority || uri.authority == _base.authority;
  }

  /// One exchange for everybody who waits. [instead] is the token that did not work:
  /// if a newer one is already here, that one is used.
  Future<String?> _refresh({required String instead}) {
    final current = _tokens.accessToken;
    if (current != null && current != instead) return Future.value(current);
    return _refreshing ??= _tokens.refresh().whenComplete(
      () => _refreshing = null,
    );
  }

  static ApiError _toApiError(DioException e) {
    if (_ourError(e.response) case final error?) {
      final status = e.response!.statusCode;
      return ApiError(
        ApiErrorCode.parse(error['code'] as String, status),
        status: status,
        message: error['message'] as String?,
        details: error['details'] is Json
            ? error['details'] as Json
            : const <String, dynamic>{},
      );
    }
    return switch (e.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.sendTimeout ||
      DioExceptionType.receiveTimeout => const ApiError(ApiErrorCode.timeout),
      // A mistake in our own code must not look like a missing network.
      _ when e.error is Error => const ApiError(ApiErrorCode.unknown),
      _ => const ApiError.offline(),
    };
  }

  /// The error body of `docs/api/core.md`, or null when somebody else answered.
  static Json? _ourError(Response<Object?>? response) {
    var data = response?.data;
    try {
      if (data is List<int>) data = jsonDecode(utf8.decode(data));
    } on FormatException {
      return null;
    }
    return switch (data) {
      {'error': final Json error} when error['code'] is String => error,
      _ => null,
    };
  }
}
