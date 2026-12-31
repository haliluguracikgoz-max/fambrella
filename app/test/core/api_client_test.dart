import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_server.dart';

class _Tokens implements TokenSource {
  @override
  String? accessToken = 'old';

  @override
  DateTime? accessExpiresAt = DateTime(2100);

  int refreshes = 0;

  /// What the server says to the refresh token.
  FutureOr<String?> Function() next = () => 'new';

  @override
  Future<String?> refresh() async {
    refreshes++;
    await Future<void>.delayed(const Duration(milliseconds: 1));
    return accessToken = await next();
  }
}

void main() {
  late FakeServer server;
  late _Tokens tokens;
  late ApiClient api;

  setUp(() {
    server = FakeServer(contract: false);
    tokens = _Tokens();
    api = ApiClient(
      base: Uri.parse('https://api.example.com'),
      tokens: tokens,
      language: () => 'tr',
      dio: Dio()..httpClientAdapter = server,
    );
  });

  /// Answers only to the token `new`.
  void expireOldToken(String call) => server.on(call, (request) {
    if (request.token != 'new') throw const FakeError(401, 'unauthorized');
    return {'ok': true};
  });

  Matcher fails(ApiErrorCode code) =>
      throwsA(isA<ApiError>().having((e) => e.code, 'code', code));

  group('an expired token', () {
    test('is renewed once for ten calls at the same moment', () async {
      expireOldToken('GET /me');
      final answers = await Future.wait([
        for (var i = 0; i < 10; i++) api.get('/me'),
      ]);
      expect(answers, everyElement({'ok': true}));
      expect(tokens.refreshes, 1);
      expect(server.called('GET /me'), hasLength(20));
    });

    test('is not renewed again by a refusal that arrives late', () async {
      final late = Completer<void>();
      server.on('GET /slow', (request) async {
        if (request.token == 'new') return {'ok': true};
        await late.future;
        throw const FakeError(401, 'unauthorized');
      });
      expireOldToken('GET /me');
      final slow = api.get('/slow');
      await api.get('/me');
      late.complete();
      expect(await slow, {'ok': true});
      expect(tokens.refreshes, 1);
    });

    test('is renewed before it runs out', () async {
      tokens.accessExpiresAt = DateTime.now().add(const Duration(seconds: 20));
      expireOldToken('GET /me');
      await api.get('/me');
      expect(server.called('GET /me'), hasLength(1));
    });

    test('is tried only once: a second refusal is an error', () async {
      server.on('GET /me', (_) => throw const FakeError(401, 'unauthorized'));
      await expectLater(api.get('/me'), fails(ApiErrorCode.unauthorized));
      expect(tokens.refreshes, 1);
    });

    test('whose new one gets lost on the way is asked for again', () async {
      expireOldToken('GET /me');
      tokens.next = () => throw const ApiError.offline();
      await expectLater(api.get('/me'), fails(ApiErrorCode.offline));
      tokens
        ..accessToken = 'old'
        ..next = () => 'new';
      expect(await api.get('/me'), {'ok': true});
      expect(tokens.refreshes, 2);
    });

    test('that nobody renews any more ends in an error', () async {
      expireOldToken('GET /me');
      tokens.next = () => null;
      await expectLater(api.get('/me'), fails(ApiErrorCode.unauthorized));
      await expectLater(api.get('/me'), fails(ApiErrorCode.unauthorized));
      expect(server.called('GET /me'), hasLength(1));
    });
  });

  test('the token never goes to another server', () async {
    server.answer('GET /photo', {'ok': true});
    await api.get('/photo');
    await api.get('https://elsewhere.example.com/v1/photo');
    expect([for (final r in server.requests) r.token], ['old', null]);
  });

  group('errors', () {
    test('carry code, words and details of the server', () async {
      server.on(
        'POST /auth/verify',
        (_) => throw const FakeError(
          422,
          'code_invalid',
          message: 'Kod yanlış',
          details: {'triesLeft': 3},
        ),
      );
      try {
        await api.public('POST', '/auth/verify');
        fail('must throw');
      } on ApiError catch (e) {
        expect(e.code, ApiErrorCode.codeInvalid);
        expect(e.message, 'Kod yanlış');
        expect(e.details['triesLeft'], 3);
        expect(e.isTemporary, isFalse);
      }
    });

    for (final status in [404, 401, 302, 500, 503, 511, 200]) {
      test('a foreign page with $status counts as no connection', () async {
        server.on('GET /me', (_) => throw FakePage(status));
        try {
          await api.get('/me');
          fail('must throw');
        } on ApiError catch (e) {
          expect(e.code, ApiErrorCode.offline);
          expect(e.status, isNull);
          expect(e.isTemporary, isTrue);
          expect(e.isGone, isFalse);
        }
        expect(tokens.refreshes, 0);
      });
    }

    test("the host's own words in JSON count as no connection", () async {
      server.on('GET /me', (_) => throw const FakePage(404, isJson: true));
      await expectLater(api.get('/me'), fails(ApiErrorCode.offline));
    });

    test('an empty redirect is not taken for a success', () async {
      server.on('POST /chat', (_) => throw const FakePage(302, isEmpty: true));
      await expectLater(api.post('/chat'), fails(ApiErrorCode.offline));
    });

    test('a foreign page is not taken for a photo', () async {
      server
        ..on('GET /media/1', (_) => Uint8List.fromList([1, 2, 3]))
        ..on('GET /media/2', (_) => throw const FakePage(200));
      expect(await api.bytes('/v1/media/1'), [1, 2, 3]);
      await expectLater(api.bytes('/v1/media/2'), fails(ApiErrorCode.offline));
    });

    test('a photo that is gone says so', () async {
      server.on('GET /media/1', (_) => throw const FakeError(404, 'not_found'));
      await expectLater(api.bytes('/v1/media/1'), fails(ApiErrorCode.notFound));
    });

    test('a certificate that is not ours counts as no connection', () async {
      api = ApiClient(
        base: Uri.parse('https://api.example.com'),
        tokens: tokens,
        language: () => 'tr',
        dio: Dio()..httpClientAdapter = _BadCertificate(),
      );
      await expectLater(api.get('/me'), fails(ApiErrorCode.offline));
    });

    test('an answer that breaks off counts as no connection', () async {
      server.on('GET /me', (_) => throw const LostAnswer());
      await expectLater(api.get('/me'), fails(ApiErrorCode.offline));
    });
  });

  group('sendNow', () {
    test('gives up after eight seconds and does not try again', () {
      fakeAsync((time) {
        server.on('POST /sirens', (_) => Completer<Object?>().future);
        ApiError? error;
        api
            .sendNow('POST', '/sirens', body: {'id': '1'})
            .then<void>((_) {}, onError: (Object e) => error = e as ApiError);
        time.elapse(const Duration(seconds: 7));
        expect(error, isNull);
        time.elapse(const Duration(seconds: 2));
        expect(error?.code, ApiErrorCode.timeout);
        time.elapse(const Duration(hours: 1));
        expect(server.called('POST /sirens'), hasLength(1));
      });
    });

    test('is not sent any more when the token took too long', () {
      fakeAsync((time) {
        tokens
          ..accessExpiresAt = DateTime(2000)
          ..next = () =>
              Future.delayed(const Duration(seconds: 20), () => 'new');
        server.answer('POST /sirens', {'ok': true});
        ApiError? error;
        api
            .sendNow('POST', '/sirens')
            .then<void>((_) {}, onError: (Object e) => error = e as ApiError);
        time.elapse(const Duration(minutes: 1));
        expect(error?.code, ApiErrorCode.timeout);
        expect(server.requests, isEmpty);
      });
    });

    test('gives the answer when there is one', () async {
      server.answer('POST /sirens', {'id': '1'});
      expect(await api.sendNow('POST', '/sirens'), {'id': '1'});
    });
  });

  test('sends language and JSON', () async {
    server.on('PATCH /me', (request) => request.body);
    expect(await api.patch('/me', {'lang': 'ar'}), {'lang': 'ar'});
    expect(jsonEncode(server.requests.single.body), '{"lang":"ar"}');
  });
}

class _BadCertificate implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => throw const HandshakeException('CERTIFICATE_VERIFY_FAILED');

  @override
  void close({bool force = false}) {}
}
