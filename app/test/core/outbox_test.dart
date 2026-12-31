import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fambrella/core/api/api_client.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/core/outbox/outbox_store.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_server.dart';

class _Tokens implements TokenSource {
  @override
  String? accessToken = 'token';

  @override
  DateTime? accessExpiresAt = DateTime(2100);

  @override
  Future<String?> refresh() async => accessToken = 'token';
}

void main() {
  late FakeServer server;
  late MemoryOutboxStore store;
  late List<String> arrived;

  Outbox start() => Outbox(
    store: store,
    random: Random(1),
    api: ApiClient(
      base: Uri.parse('https://api.example.com'),
      tokens: _Tokens(),
      language: () => 'tr',
      dio: Dio()..httpClientAdapter = server,
    ),
  );

  setUp(() {
    server = FakeServer(contract: false);
    store = MemoryOutboxStore();
    arrived = [];
    server.on('POST /chat', (request) {
      arrived.add((request.body! as Map)['id'] as String);
      return request.body;
    });
  });

  Future<OutboxItem> write(
    Outbox outbox,
    String id, {
    String queue = 'chat',
    String path = '/chat',
  }) => outbox.add(queue: queue, method: 'POST', path: path, body: {'id': id});

  test('keeps the order of a queue, also when the first one takes long', () {
    fakeAsync((time) {
      server.on('POST /chat', (request) async {
        final id = (request.body! as Map)['id'] as String;
        if (id == '1') await Future<void>.delayed(const Duration(seconds: 5));
        arrived.add(id);
        return null;
      });
      final outbox = start();
      for (final id in ['1', '2', '3']) {
        write(outbox, id);
      }
      time.elapse(const Duration(seconds: 4));
      expect(arrived, isEmpty);
      time.elapse(const Duration(seconds: 2));
      expect(arrived, ['1', '2', '3']);
      expect(outbox.items, isEmpty);
    });
  });

  test('notes for this app stay on this phone, also after a restart', () {
    fakeAsync((async) {
      server
        ..isOffline = true
        ..on('DELETE /mood', (_) => null);
      final outbox = start();
      for (final (method, body) in const [
        ('POST', {'id': 'one', '_of': 'ayse'}),
        ('DELETE', {'_of': 'ayse'}),
      ]) {
        outbox.add(
          queue: 'chat',
          method: method,
          path: method == 'POST' ? '/chat' : '/mood',
          body: body,
        );
      }
      async.elapse(const Duration(seconds: 1));
      outbox.dispose();

      server.isOffline = false;
      final next = start()..load();
      async.elapse(const Duration(seconds: 5));
      expect(server.requests.map((request) => request.body), [
        {'id': 'one'},
        null,
      ]);
      next.dispose();
    });
  });

  test('one queue does not hold up another', () {
    fakeAsync((time) {
      server.on('POST /doses', (_) => throw const FakeError(500, 'internal'));
      final outbox = start();
      write(outbox, 'dose', queue: 'doses', path: '/doses');
      write(outbox, 'message');
      time.elapse(const Duration(seconds: 1));
      expect(arrived, ['message']);
      expect([for (final item in outbox.items) item.id], ['dose']);
    });
  });

  test('waits longer and longer, and sends the same id again', () {
    fakeAsync((time) {
      final outbox = start();
      server.isOffline = true;
      write(outbox, '1');
      final tries = <int>[];
      var before = 0;
      for (var second = 0; second < 300; second++) {
        time.elapse(const Duration(seconds: 1));
        final attempts = outbox.items.single.attempts;
        if (attempts != before) tries.add(second);
        before = attempts;
      }
      final gaps = [
        for (var i = 1; i < tries.length; i++) tries[i] - tries[i - 1],
      ];
      expect(gaps, orderedEquals([...gaps]..sort()));
      expect(gaps.first, lessThanOrEqualTo(4));
      expect(gaps.last, greaterThanOrEqualTo(30));

      server.isOffline = false;
      outbox.kick();
      time.elapse(const Duration(seconds: 1));
      expect(arrived, ['1']);
      expect(outbox.items, isEmpty);
    });
  });

  test('an answer that is lost leads to a repetition with the same id', () {
    fakeAsync((time) {
      server.on('POST /chat', (request) {
        arrived.add((request.body! as Map)['id'] as String);
        if (arrived.length == 1) throw const LostAnswer();
        return request.body;
      });
      final outbox = start();
      write(outbox, '1');
      write(outbox, '2');
      time.elapse(const Duration(seconds: 10));
      expect(arrived, ['1', '1', '2']);
      expect(outbox.items, isEmpty);
    });
  });

  const problems = <(String, Exception)>[
    ('the 404 page of the host', FakePage(404)),
    ('the page of a hotel Wi-Fi', FakePage(200)),
    ('a restart of the server', FakeError(500, 'internal')),
    ('too many calls', FakeError(429, 'rate_limited')),
    ('an ended sign-in', FakeError(401, 'unauthorized')),
    ('an ended licence', FakeError(402, 'licence_required')),
  ];
  for (final (what, problem) in problems) {
    test('survives $what', () {
      fakeAsync((time) {
        var isBroken = true;
        server.on('POST /chat', (request) {
          if (isBroken) throw problem;
          arrived.add((request.body! as Map)['id'] as String);
          return request.body;
        });
        final outbox = start();
        write(outbox, '1');
        time.elapse(const Duration(minutes: 5));
        expect(outbox.items.single.isWaiting, isTrue);
        isBroken = false;
        time.elapse(const Duration(minutes: 3));
        expect(arrived, ['1']);
      });
    });
  }

  test('waits as long as the server asks for', () {
    fakeAsync((time) {
      var calls = 0;
      server.on('POST /chat', (_) {
        calls++;
        throw const FakeError(
          429,
          'rate_limited',
          details: {'retryAfterSec': 50},
        );
      });
      final outbox = start();
      write(outbox, '1');
      time.elapse(const Duration(seconds: 49));
      expect(calls, 1);
      time.elapse(const Duration(seconds: 3));
      expect(calls, 2);
      outbox.dispose();
    });
  });

  test('a refused write is kept for the person, the next ones go on', () {
    fakeAsync((time) {
      server.on('POST /chat', (request) {
        final id = (request.body! as Map)['id'] as String;
        if (id == '1') {
          throw const FakeError(403, 'forbidden', message: 'Olmuyor');
        }
        arrived.add(id);
        return null;
      });
      final outbox = start();
      final results = <OutboxResult>[];
      outbox.results.listen(results.add);
      write(outbox, '1');
      write(outbox, '2');
      time.elapse(const Duration(seconds: 1));
      expect(arrived, ['2']);
      expect(outbox.items.single.failed, 'Olmuyor');
      expect([for (final r in results) r.sent], [false, true]);

      // The person tries again, and now it works.
      server.on('POST /chat', (_) => null);
      outbox.retry('1');
      time.elapse(const Duration(seconds: 1));
      expect(outbox.items, isEmpty);
    });
  });

  test('a file is uploaded once, and once more when the person asks', () async {
    final folder = Directory.systemTemp.createTempSync('fambrella_outbox');
    addTearDown(() => folder.deleteSync(recursive: true));
    final voice = File('${folder.path}/voice.m4a')..writeAsBytesSync([1, 2]);
    var uploads = 0;
    final asked = <Object?>[];
    var answer = const FakeError(500, 'internal');
    server
      ..on('POST /media', (_) => {'mediaId': 'sound-${++uploads}'})
      ..on('POST /chat', (request) {
        asked.add(((request.body! as Map)['voice'] as Map)['mediaId']);
        throw answer;
      });
    final outbox = start();
    addTearDown(outbox.dispose);
    Future<void> until(bool Function() isSo) async {
      while (!isSo()) {
        await Future<void>.delayed(const Duration(milliseconds: 5));
      }
    }

    await outbox.add(
      queue: 'chat',
      method: 'POST',
      path: '/chat',
      body: {
        'id': '1',
        'voice': {'ms': 3000},
      },
      file: OutboxFile(
        path: voice.path,
        uploadTo: '/media',
        into: 'voice.mediaId',
      ),
    );
    await until(() => outbox.items.single.attempts == 1);
    // The server lets go of a file that no message has come for within a week.
    answer = const FakeError(400, 'invalid_request');
    outbox.kick();
    await until(() => !outbox.items.single.isWaiting);
    expect(asked, ['sound-1', 'sound-1']);

    unawaited(outbox.retry('1'));
    await until(() => asked.length == 3 && !outbox.items.single.isWaiting);
    voice.deleteSync();
    unawaited(outbox.retry('1'));
    await until(() => asked.length == 4 && !outbox.items.single.isWaiting);
    expect(asked, ['sound-1', 'sound-1', 'sound-2', 'sound-2']);
  });

  test('goes on after a restart, in the same order', () {
    fakeAsync((time) {
      server.isOffline = true;
      final before = start();
      write(before, '1');
      write(before, '2');
      time.elapse(const Duration(seconds: 1));
      before.dispose();

      server.isOffline = false;
      final after = start();
      after.load();
      write(after, '3');
      time.elapse(const Duration(seconds: 1));
      expect(arrived, ['1', '2', '3']);
    });
  });

  test('what has to happen now never waits here', () {
    final outbox = start();
    for (final path in ['sirens', 'checkins', 'timers', 'trips']) {
      expect(
        () => write(outbox, '1', path: '/families/1/$path'),
        throwsAssertionError,
      );
    }
    expect(
      () => outbox.add(
        queue: 'checkins',
        method: 'POST',
        path: '/families/1/checkins/2/answer',
        body: {'answer': 'help'},
      ),
      throwsAssertionError,
    );
  });

  group('what has waited too long', () {
    const day = Duration(hours: 24);

    /// Writes three things without internet and comes back after [wait]: one that stays
    /// true, one that goes away, and one that asks.
    void after(
      Duration wait,
      void Function(FakeAsync time, Outbox outbox, List<OutboxResult> results)
      then, {
      bool restarts = false,
    }) => fakeAsync((time) {
      withClock(time.getClock(DateTime(2026, 12)), () {
        server.isOffline = true;
        var outbox = start()
          ..add(
            queue: 'lists',
            method: 'POST',
            path: '/chat',
            body: {'id': 'milk'},
          )
          ..add(
            queue: 'checkins',
            method: 'POST',
            path: '/chat',
            body: {'id': 'ok'},
            lasts: day,
          )
          ..add(
            queue: 'chat',
            method: 'POST',
            path: '/chat',
            body: {'id': 'fetch me'},
            lasts: day,
            asksWhenLate: true,
          );
        time.flushMicrotasks();
        if (restarts) outbox.dispose();
        time.elapse(wait);
        server.isOffline = false;
        if (restarts) outbox = start();
        final results = <OutboxResult>[];
        outbox.results.listen(results.add);
        restarts ? outbox.load() : outbox.kick();
        time.elapse(const Duration(seconds: 1));
        then(time, outbox, results);
        outbox.dispose();
      });
    });

    test('within a day everything is sent', () {
      after(const Duration(hours: 23), (_, outbox, _) {
        expect(arrived, unorderedEquals(['milk', 'ok', 'fetch me']));
        expect(outbox.items, isEmpty);
      });
    });

    for (final restarts in [false, true]) {
      test(
        'is not sent by itself${restarts ? ', nor after a restart' : ''}',
        () {
          after(const Duration(days: 21), restarts: restarts, (
            time,
            outbox,
            results,
          ) {
            expect(arrived, ['milk']);
            final left = outbox.items.single;
            expect(left.id, 'fetch me');
            expect(left.failed, ApiErrorCode.gone.name);
            expect(
              [for (final result in results) result.item.id],
              isNot(contains('ok')),
              reason: 'nobody has to hear of it',
            );

            // The person says it once more, so it is as new as on the first day.
            server.isOffline = true;
            outbox.retry('fetch me');
            time.elapse(const Duration(hours: 5));
            expect(outbox.items.single.isWaiting, isTrue);
            server.isOffline = false;
            outbox.kick();
            time.elapse(const Duration(seconds: 1));
            expect(arrived, ['milk', 'fetch me']);
            expect(outbox.items, isEmpty);
          });
        },
      );
    }

    test('lets go what was written later', () {
      fakeAsync((time) {
        withClock(time.getClock(DateTime(2026, 12)), () {
          server.isOffline = true;
          final outbox = start();
          Future<void> say(String id) => outbox.add(
            queue: 'chat',
            method: 'POST',
            path: '/chat',
            body: {'id': id},
            lasts: day,
            asksWhenLate: true,
          );
          say('yesterday');
          time.elapse(const Duration(hours: 20));
          say('today');
          time.elapse(const Duration(hours: 10));
          server.isOffline = false;
          outbox.kick();
          time.elapse(const Duration(seconds: 1));
          expect(arrived, ['today']);
          expect(outbox.items.single.id, 'yesterday');
          outbox.dispose();
        });
      });
    });
  });
}
