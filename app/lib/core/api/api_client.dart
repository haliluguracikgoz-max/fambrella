import 'dart:async';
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
      ..validateStatus = (status) => status != null && status < 400;
  }

  final Dio _dio;
  final Uri _base;
  final TokenSource _tokens;
  final String Function() _language;
  Future<String?>? _refreshing;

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
        onSendProgress: onProgress == null
            ? null
            : (sent, total) => onProgress(total <= 0 ? 0 : sent / total),
      );
      final data = response.data;
      return data is String && data.isEmpty ? null : data;
    } on DioException catch (e) {
      final error = _toApiError(e);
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
    final response = e.response;
    if (response == null) {
      return switch (e.type) {
        DioExceptionType.connectionTimeout ||
        DioExceptionType.sendTimeout ||
        DioExceptionType.receiveTimeout => const ApiError(ApiErrorCode.timeout),
        DioExceptionType.connectionError => const ApiError.offline(),
        _ when e.error is SocketException || e.error is HttpException =>
          const ApiError.offline(),
        _ => const ApiError(ApiErrorCode.unknown),
      };
    }
    final data = response.data;
    final error = data is Json && data['error'] is Json
        ? data['error'] as Json
        : const <String, dynamic>{};
    return ApiError(
      ApiErrorCode.parse(error['code'] as String?, response.statusCode),
      status: response.statusCode,
      message: error['message'] as String?,
      details: error['details'] is Json
          ? error['details'] as Json
          : const <String, dynamic>{},
    );
  }
}
