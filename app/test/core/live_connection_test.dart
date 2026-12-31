import 'dart:math';

import 'package:fake_async/fake_async.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/last_touch.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_server.dart';

/// Always the shortest wait, so that the steps can be counted.
class _NoJitter implements Random {
  @override
  int nextInt(int max) => 0;

  @override
  double nextDouble() => 0;

  @override
  bool nextBool() => false;
}

void main() {
  late FakeServer server;
  late List<bool> asked;
  late Future<String?> Function() token;
  late bool isSomebodyHere;

  setUp(() {
    server = FakeServer(contract: false);
    asked = [];
    token = () async => 'token-${asked.length}';
    isSomebodyHere = true;
  });

  LiveConnection start() => LiveConnection(
    url: Uri.parse('wss://api.example.com/v1/ws'),
    token: ({force = false}) {
      asked.add(force);
      return token();
    },
    isSomebodyHere: () => isSomebodyHere,
    open: server.open,
    random: _NoJitter(),
  )..start();

  test('signs in first and passes on what changed', () {
    fakeAsync((time) {
      final live = start();
      final heard = <LiveEvent>[];
      live.events.listen(heard.add);
      time.flushMicrotasks();
      expect(live.status.value, LiveStatus.ready);
      expect(server.sockets.single.heard, [
        {'type': 'auth', 'token': 'token-1'},
      ]);
      server.emit('member.changed', {'memberId': 'mehmet'});
      time.flushMicrotasks();
      expect(heard.single.type, 'member.changed');
      expect(heard.single.data['memberId'], 'mehmet');
      live.dispose();
    });
  });

  test('waits longer after every failure, half a minute at most', () {
    fakeAsync((time) {
      server.isOffline = true;
      final live = start();
      final opened = <int>[];
      for (var second = 0; second <= 120; second++) {
        time.flushMicrotasks();
        while (opened.length < server.sockets.length) {
          opened.add(second);
        }
        time.elapse(const Duration(seconds: 1));
      }
      expect(opened, [0, 1, 3, 7, 15, 30, 60, 90, 120]);
      expect(live.status.value, LiveStatus.waiting);

      // The network is back: at once, and from the start again.
      server.isOffline = false;
      live.retryNow();
      time.flushMicrotasks();
      expect(live.status.value, LiveStatus.ready);
      live.dispose();
    });
  });

  test('says after a gap that everything on screen may be old', () {
    fakeAsync((time) {
      final live = start();
      var resyncs = 0;
      live.resyncs.listen((_) => resyncs++);
      time.elapse(const Duration(seconds: 1));
      expect(resyncs, 0, reason: 'the first connection has no gap');
      server.sockets.last.drop();
      time.elapse(const Duration(seconds: 2));
      expect(live.status.value, LiveStatus.ready);
      expect(resyncs, 1);
      live.dispose();
    });
  });

  test('does not hammer a server that breaks off again and again', () {
    fakeAsync((time) {
      final live = start();
      for (var second = 0; second < 60; second++) {
        time.elapse(const Duration(seconds: 1));
        server.sockets.last.drop();
      }
      expect(server.sockets.length, lessThan(9));
      live.dispose();
    });
  });

  test('starts from the shortest wait after a stable connection', () {
    fakeAsync((time) {
      final live = start();
      for (var i = 0; i < 4; i++) {
        time.elapse(const Duration(minutes: 1));
        server.sockets.last.drop();
        time.elapse(const Duration(milliseconds: 1100));
        expect(live.status.value, LiveStatus.ready);
      }
      live.dispose();
    });
  });

  test('takes a new token when the server refuses this one', () {
    fakeAsync((time) {
      final live = start();
      time.elapse(const Duration(seconds: 1));
      server.sockets.last.drop(4401);
      time.elapse(const Duration(seconds: 2));
      expect(asked, [false, true]);
      expect(live.status.value, LiveStatus.ready);
      live.dispose();
    });
  });

  test('stops when nobody is signed in any more', () {
    fakeAsync((time) {
      final live = start();
      time.elapse(const Duration(seconds: 1));
      token = () async => null;
      server.sockets.last.drop(4401);
      time.elapse(const Duration(hours: 1));
      expect(live.status.value, LiveStatus.off);
      expect(server.sockets, hasLength(1));
      live.dispose();
    });
  });

  test('goes on trying when the new token cannot be fetched', () {
    fakeAsync((time) {
      final live = start();
      time.elapse(const Duration(seconds: 1));
      token = () async => throw const ApiError.offline();
      server.sockets.last.drop(4401);
      time.elapse(const Duration(minutes: 5));
      expect(live.status.value, LiveStatus.waiting);
      token = () async => 'fresh';
      time.elapse(const Duration(seconds: 45));
      expect(live.status.value, LiveStatus.ready);
      live.dispose();
    });
  });

  test('gives up on something that never says ready', () {
    fakeAsync((time) {
      server.isSilent = true;
      final live = start();
      time.elapse(const Duration(seconds: 14));
      expect(server.sockets, hasLength(1));
      time.elapse(const Duration(seconds: 3));
      expect(server.sockets, hasLength(2));
      server.isSilent = false;
      time.elapse(const Duration(minutes: 1));
      expect(live.status.value, LiveStatus.ready);
      live.dispose();
    });
  });

  test('is closed while the app is in the background', () {
    fakeAsync((time) {
      final live = start();
      time.elapse(const Duration(seconds: 1));
      live.stop();
      server.sockets.last.drop();
      time.elapse(const Duration(hours: 1));
      expect(server.sockets, hasLength(1));
      expect(live.status.value, LiveStatus.off);
      live.start();
      time.flushMicrotasks();
      expect(live.status.value, LiveStatus.ready);
      live.dispose();
    });
  });

  group('watching the family', () {
    List<Object?> watched() => [
      for (final message in server.sockets.last.heard)
        if (message['type'] == 'watch') message['on'],
    ];

    test('is repeated every half minute until the map closes', () {
      fakeAsync((time) {
        final live = start();
        time.flushMicrotasks();
        live.watchFamily('yilmaz', on: true);
        expect(watched(), [true]);
        time.elapse(const Duration(seconds: 61));
        expect(watched(), [true, true, true]);
        live.watchFamily('yilmaz', on: false);
        time.elapse(const Duration(minutes: 5));
        expect(watched(), [true, true, true, false]);
        live.dispose();
      });
    });

    test('goes on by itself after a gap', () {
      fakeAsync((time) {
        final live = start();
        time.flushMicrotasks();
        live.watchFamily('yilmaz', on: true);
        server.sockets.last.drop();
        time.elapse(const Duration(seconds: 2));
        expect(server.sockets, hasLength(2));
        expect(watched(), [true]);
        live.dispose();
      });
    });

    test('rests while nobody touches the screen', () {
      fakeAsync((time) {
        final live = start();
        time.flushMicrotasks();
        live.watchFamily('yilmaz', on: true);
        isSomebodyHere = false;
        time.elapse(const Duration(hours: 1));
        expect(watched(), [true]);
        isSomebodyHere = true;
        live.somebodyIsBack();
        expect(watched(), [true, true]);
        live.dispose();
      });
    });
  });

  test('LastTouch: five minutes, and a word when somebody is back', () {
    fakeAsync((time) {
      final touch = LastTouch();
      var back = 0;
      touch.addListener(() => back++);
      time.elapse(const Duration(minutes: 4));
      expect(touch.isHere, isTrue);
      touch.now();
      time.elapse(const Duration(minutes: 4));
      expect(touch.isHere, isTrue);
      expect(back, 0);
      time.elapse(const Duration(minutes: 1));
      expect(touch.isHere, isFalse);
      touch.now();
      expect(touch.isHere, isTrue);
      expect(back, 1);
      touch.dispose();
    });
  });
}
