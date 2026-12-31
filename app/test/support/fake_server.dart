import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stream_channel/stream_channel.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'contract.dart';
import 'family.dart';

/// What the app sent.
class FakeRequest {
  const FakeRequest(this.method, this.path, this.query, this.body, this.token);

  final String method;

  /// Below `/v1`, without the query.
  final String path;
  final Map<String, String> query;

  /// The decoded JSON.
  final Object? body;
  final String? token;

  String get call => '$method $path';

  @override
  String toString() => '$call $query ${jsonEncode(body)}';
}

/// Throw it in an answer: `throw FakeError(409, 'conflict')`.
class FakeError implements Exception {
  const FakeError(this.status, this.code, {this.message, this.details});

  final int status;
  final String code;
  final String? message;
  final Json? details;
}

/// A page that does not come from our server: the host's 404 while the server restarts,
/// the sign-in of a hotel Wi-Fi. `throw const FakePage(404)`.
class FakePage implements Exception {
  const FakePage(this.status, {this.isJson = false, this.isEmpty = false});

  final int status;

  /// The host itself also speaks JSON, but not ours.
  final bool isJson;
  final bool isEmpty;
}

/// The server has done it, but its answer never arrives.
class LostAnswer implements Exception {
  const LostAnswer();
}

typedef FakeAnswer = FutureOr<Object?> Function(FakeRequest request);

/// Stands in for the server at the lowest level, so that tests go through the real
/// `ApiClient` with its tokens and errors. It knows the family of `family.dart`; teach
/// it the rest:
///
/// ```dart
/// app.server.answer('GET $familyPath/meds', listToJson([medJson()]));
/// app.server.on('POST $familyPath/meds', (request) => request.body);
/// ```
///
/// It cannot say what the real one never says: every request and every answer is held
/// against [Contract], and whatever does not fit fails the test at its end.
class FakeServer implements HttpClientAdapter {
  FakeServer({this.contract = true}) {
    addTearDown(() => expect(problems, isEmpty, reason: _why));
    answer('GET /me', meJson());
    answer('GET /me/licence', licenceJson());
    answer('POST /me/licence/refresh', licenceJson());
    answer('PATCH /me', meJson());
    answer('GET $familyPath', familyJson());
    answer('GET $familyPath/locations', locationsJson());
    answer('GET $familyPath/shares', sharesJson());
    answer('GET $familyPath/places', placesJson());
    answer('GET $familyPath/checkins', listToJson(const []));
    answer('GET $familyPath/timers', listToJson(const []));
    answer('GET $familyPath/trips', pageJson(const []));
    answer('GET /me/devices', devicesJson());
    answer('GET /me/timers', listToJson(const []));
    answer('POST /auth/otp', {'newcomersFrom': null});
    answer('POST /auth/verify', sessionJson());
    answer('POST /auth/refresh', renewedJson());
    answer('POST /auth/logout', null);
  }

  static const _why =
      'The real server is different, see docs/api/contract.json. Either the app or the '
      'test is wrong';

  /// False only where a test invents calls of its own, to see how any call behaves.
  final bool contract;

  /// Where app, test and the real server do not fit together.
  final problems = <String>{};

  /// What the tests of this file make up on purpose, because something newer than this
  /// app may say it one day: `FakeServer.invented.add('pet.fed')`.
  static final invented = <String>{};

  final _answers = <String, FakeAnswer>{};

  /// Everything the app asked for, oldest first.
  final requests = <FakeRequest>[];

  /// The calls nobody has taught it. They got a 404.
  final unanswered = <String>{};

  /// The live connections. The newest is the last one.
  final sockets = <FakeSocket>[];

  /// No internet: every call fails before it reaches us.
  bool isOffline = false;

  /// Something takes the live connection but never says `ready`.
  bool isSilent = false;

  /// Answers a call like `GET /families/yilmaz/meds` (without its query).
  void answer(String call, Object? json) => on(call, (_) => json);

  void on(String call, FakeAnswer answer) => _answers[call] = answer;

  /// From now on it knows nothing below [path] any more, like a family for whoever was
  /// removed from it.
  void forget(String path) => _answers.removeWhere((call, _) {
    final known = call.split(' ').last;
    return known == path || known.startsWith('$path/');
  });

  /// All calls of one kind, for checks.
  List<FakeRequest> called(String call) => [
    for (final request in requests)
      if (request.call == call) request,
  ];

  /// Tells the app that something changed.
  void emit(String type, [Json data = const {}]) {
    _note('event', () => Contract.ours.event(type, data));
    sockets.last.say({
      'id': 'event-${sockets.last.said}',
      'type': type,
      'familyId': familyId,
      'data': data,
    });
  }

  void _note(String what, List<String> Function() check) {
    if (!contract) return;
    for (final problem in check()) {
      final line = '$what: $problem';
      if (!invented.any(line.contains)) problems.add(line);
    }
  }

  WebSocketChannel open(Uri url) {
    final socket = FakeSocket(
      isOffline: isOffline,
      isSilent: isSilent,
      onHeard: (frame) => _note('app', () => Contract.ours.frame(frame)),
    );
    sockets.add(socket);
    return socket;
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (isOffline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
        error: const SocketException('offline'),
      );
    }
    final path = options.uri.path;
    final request = FakeRequest(
      options.method,
      // The real one knows nothing outside of it either.
      path.startsWith('/v1/') ? path.substring(3) : 'not below /v1: $path',
      options.uri.queryParameters,
      _bodyOf(options.data),
      (options.headers['Authorization'] as String?)?.replaceFirst(
        'Bearer ',
        '',
      ),
    );
    requests.add(request);
    _note(
      request.call,
      () => Contract.ours.request(
        request.method,
        request.path,
        request.query,
        request.body,
        isFile: options.data is FormData,
      ),
    );
    try {
      final answer = _answers[request.call];
      if (answer == null) {
        unanswered.add(request.call);
        throw FakeError(
          404,
          'not_found',
          message: 'FakeServer has no answer for ${request.call}',
        );
      }
      final json = await answer(request);
      _note(
        request.call,
        () => Contract.ours.answer(
          request.method,
          request.path,
          json is Uint8List ? json : _bodyOf(json),
        ),
      );
      return json is Uint8List
          // With its type, as the real one: a text would be the page of a hotel Wi-Fi.
          ? ResponseBody.fromBytes(
              json,
              200,
              headers: {
                Headers.contentTypeHeader: ['image/jpeg'],
              },
            )
          : _json(json == null ? 204 : 200, json);
    } on FakeError catch (e) {
      _note(request.call, () => Contract.ours.error(e.status, e.code));
      return _json(e.status, {
        'error': {
          'code': e.code,
          'message': e.message ?? e.code,
          'details': e.details ?? <String, dynamic>{},
        },
      });
    } on FakePage catch (e) {
      if (e.isEmpty) return ResponseBody.fromString('', e.status);
      if (e.isJson) {
        return _json(e.status, {
          'status': 'error',
          'code': e.status,
          'message': 'Application not found',
        });
      }
      return ResponseBody.fromString(
        '<!doctype html><title>Not ours</title>',
        e.status,
        headers: {
          Headers.contentTypeHeader: ['text/html; charset=utf-8'],
        },
      );
    } on LostAnswer {
      throw const HttpException('Connection closed before full header');
    }
  }

  static Object? _bodyOf(Object? data) => switch (data) {
    null => null,
    // Files are only counted, not read.
    final FormData form => {
      for (final field in form.fields) field.key: field.value,
      'files': form.files.length,
    },
    // As it would arrive: only what JSON can carry.
    _ => jsonDecode(jsonEncode(data)),
  };

  static ResponseBody _json(int status, Object? json) =>
      ResponseBody.fromString(
        json == null ? '' : jsonEncode(json),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  void close({bool force = false}) {}
}

/// The answer after signing in.
Json sessionJson({String me = 'ayse'}) => {
  'accessToken': 'access',
  'accessExpiresAt': '2027-01-30T09:00:00.000Z',
  'refreshToken': 'refresh',
  'deviceId': 'device',
  'deviceToken': 'device-token',
  'user': userJson(id: me),
  'isNewUser': false,
};

/// The answer to `POST /auth/refresh`.
Json renewedJson() => {
  for (final key in ['accessToken', 'accessExpiresAt', 'refreshToken'])
    key: sessionJson()[key],
};

/// One live connection, seen from the server.
class FakeSocket with StreamChannelMixin<dynamic> implements WebSocketChannel {
  FakeSocket({
    bool isOffline = false,
    bool isSilent = false,
    void Function(Json frame)? onHeard,
  }) : _isOffline = isOffline,
       _isSilent = isSilent,
       _onHeard = onHeard;

  final bool _isOffline;
  final bool _isSilent;
  final void Function(Json frame)? _onHeard;
  final _toApp = StreamController<dynamic>();

  /// What the app sent.
  final heard = <Json>[];
  int said = 0;

  @override
  int? closeCode;

  @override
  String? closeReason;

  @override
  String? get protocol => null;

  @override
  Future<void> get ready async {
    if (_isOffline) throw const SocketException('offline');
  }

  @override
  Stream<dynamic> get stream => _toApp.stream;

  @override
  late final WebSocketSink sink = _FakeSink(this);

  void say(Json message) {
    said++;
    if (!_toApp.isClosed) _toApp.add(jsonEncode(message));
  }

  /// The connection breaks. 4401 means that the token was refused.
  void drop([int code = 1006]) {
    closeCode = code;
    unawaited(_toApp.close());
  }

  void _hear(Json message) {
    heard.add(message);
    _onHeard?.call(message);
    if (message['type'] == 'auth' && !_isSilent) say({'type': 'ready'});
  }
}

class _FakeSink implements WebSocketSink {
  _FakeSink(this._socket);

  final FakeSocket _socket;

  @override
  void add(dynamic message) =>
      _socket._hear(jsonDecode(message as String) as Json);

  @override
  void addError(Object error, [StackTrace? stackTrace]) {}

  @override
  Future<void> addStream(Stream<dynamic> stream) => stream.forEach(add);

  @override
  Future<void> close([int? closeCode, String? closeReason]) async {}

  @override
  Future<void> get done async {}
}
