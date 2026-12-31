import 'dart:async';

import 'package:fambrella/core/api/cache_store.dart';
import 'package:flutter/foundation.dart';

import '../support/app.dart';

/// A small read like the ones of the features: names of the family that can be added
/// through the outbox or by waiting for the answer.
final _names = cachedRead<List<String>>(
  request: (ref) => ReadRequest('${ref.watch(familyPathProvider)}/names'),
  decode: (json) => [
    for (final name in (json! as Json)['names'] as List<dynamic>)
      name as String,
  ],
  refreshOn: {'names.changed'},
  patch: (names, event) => switch (event.data['add']) {
    final String name => [...names, name],
    _ => null,
  },
  unsent: Unsent(
    'names',
    (names, item) => [...names, item.body!['name'] as String],
  ),
);

const _call = 'GET $familyPath/names';
const _blink = Duration(milliseconds: 300);

void main() {
  FakeServer.invented.addAll(['names', 'something.else']);

  List<String>? shown(
    ProviderSubscription<AsyncValue<Cached<List<String>>>> s,
  ) => s.read().valueOrNull?.value;
  ApiErrorCode? problem(
    ProviderSubscription<AsyncValue<Cached<List<String>>>> s,
  ) => s.read().valueOrNull?.problem?.code;

  Json names(List<String> names) => {'names': names};

  /// The app was open before and has saved this answer.
  void saveBefore(TestApp app, List<String> before) {
    unawaited(
      app
          .read(cacheStoreProvider)
          .write(
            '$familyPath/names',
            names(before),
            shotTime.subtract(const Duration(hours: 1)),
          ),
    );
  }

  testData('shows the saved answer first and then the new one', (time, app) {
    saveBefore(app, ['Ayşe']);
    final answer = Completer<Object?>();
    app.server.on(_call, (_) => answer.future);
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    expect(shown(read), ['Ayşe']);
    expect(
      read.read().value!.at,
      shotTime.subtract(const Duration(hours: 1)),
      reason: 'the age belongs to the answer',
    );
    answer.complete(names(['Ayşe', 'Mehmet']));
    time.elapse(_blink);
    expect(shown(read), ['Ayşe', 'Mehmet']);
  });

  testData('goes on without internet and catches up when it is back', (
    time,
    app,
  ) {
    saveBefore(app, ['Ayşe']);
    app
      ..setOnline(false)
      ..server.answer(_call, names(['Ayşe', 'Mehmet']));
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    expect(shown(read), ['Ayşe']);
    expect(problem(read), ApiErrorCode.offline);
    app.setOnline(true);
    time.elapse(_blink * 2);
    expect(shown(read), ['Ayşe', 'Mehmet']);
    expect(problem(read), isNull);
  });

  testData('says so when there is nothing to show', (time, app) {
    app
      ..setOnline(false)
      ..server.answer(_call, names(['Ayşe']));
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    expect(read.read().error, isA<ApiError>());
    app.setOnline(true);
    time.elapse(_blink * 2);
    expect(shown(read), ['Ayşe']);
  });

  testData('asks once when several things change together', (time, app) {
    app.server.answer(_call, names([]));
    app.read(liveProvider).start();
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    expect(app.server.called(_call), hasLength(1));
    for (var i = 0; i < 5; i++) {
      app.server.emit('names.changed');
      time.elapse(const Duration(milliseconds: 20));
    }
    app.server.emit('something.else');
    time.elapse(_blink * 2);
    expect(app.server.called(_call), hasLength(2));
    read.close();
  });

  testData('asks once more when something changes while it is asking', (
    time,
    app,
  ) {
    var asked = 0;
    app.server.on(_call, (_) async {
      final number = ++asked;
      await Future<void>.delayed(const Duration(seconds: 1));
      return names(['answer $number']);
    });
    app.read(liveProvider).start();
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(const Duration(seconds: 2));
    app.server.emit('names.changed');
    time.elapse(const Duration(milliseconds: 500));
    app.server.emit('names.changed');
    time.elapse(const Duration(seconds: 5));
    expect(asked, 3);
    expect(shown(read), ['answer 3']);
  });

  testData('takes a message that brings its data', (time, app) {
    app.server.answer(_call, names(['Ayşe']));
    app.read(liveProvider).start();
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    app.server.emit('names.changed', {'add': 'Can'});
    time.elapse(_blink * 2);
    expect(shown(read), ['Ayşe', 'Can']);
    expect(app.server.called(_call), hasLength(1));
  });

  testData('does not listen to another family', (time, app) {
    app.server.answer(_call, names(['Ayşe']));
    app.read(liveProvider).start();
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    app.server.sockets.last.say({
      'type': 'names.changed',
      'familyId': 'somebody-else',
      'data': {'add': 'Can'},
    });
    time.elapse(_blink * 2);
    expect(shown(read), ['Ayşe']);
  });

  testData('looks again after a gap of the live connection', (time, app) {
    app.server.answer(_call, names(['Ayşe']));
    app.read(liveProvider).start();
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    app.server
      ..answer(_call, names(['Ayşe', 'Can']))
      ..sockets.last.drop();
    time.elapse(const Duration(seconds: 3));
    expect(shown(read), ['Ayşe', 'Can']);
  });

  for (final (status, code) in [
    (404, 'not_found'),
    (410, 'gone'),
    (403, 'forbidden'),
  ]) {
    testData('forgets what we may not see any more ($code)', (time, app) {
      saveBefore(app, ['Ayşe']);
      app.server.on(_call, (_) => throw FakeError(status, code));
      final read = app.container.listen(_names, (_, _) {});
      time.elapse(_blink);
      expect(read.read().hasError, isTrue);
      expect(read.read().error, isA<ApiError>());
      CacheEntry? saved;
      unawaited(
        app
            .read(cacheStoreProvider)
            .read('$familyPath/names')
            .then((entry) => saved = entry),
      );
      time.flushMicrotasks();
      expect(saved, isNull);
    });
  }

  testData("keeps everything when only the host's own page answers", (
    time,
    app,
  ) {
    saveBefore(app, ['Ayşe']);
    app.server.on(_call, (_) => throw const FakePage(404));
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    expect(shown(read), ['Ayşe']);
    expect(problem(read), ApiErrorCode.offline);
  });

  testData('keeps the earlier answer when the new one is not readable', (
    time,
    app,
  ) {
    saveBefore(app, ['Ayşe']);
    app.server.answer(_call, {'persons': <String>[]});
    final reported = <FlutterErrorDetails>[];
    final before = FlutterError.onError;
    FlutterError.onError = reported.add;
    final read = app.container.listen(_names, (_, _) {});
    time.elapse(_blink);
    FlutterError.onError = before;
    expect(shown(read), ['Ayşe']);
    expect(problem(read), ApiErrorCode.unknown);
    expect(reported, hasLength(1));
  });

  group('a change', () {
    testData('is shown at once', (time, app) {
      app.server.answer(_call, names(['Ayşe']));
      final read = app.container.listen(_names, (_, _) {});
      time.elapse(_blink);
      unawaited(
        app.read(_names.notifier).change((now) => [...now, 'Can'], () async {
          await Future<void>.delayed(const Duration(seconds: 1));
          app.server.answer(_call, names(['Ayşe', 'Can']));
        }),
      );
      time.elapse(_blink);
      expect(shown(read), ['Ayşe', 'Can']);
      time.elapse(const Duration(seconds: 2));
      expect(shown(read), ['Ayşe', 'Can']);
    });

    testData('goes back when the server refuses', (time, app) {
      app.server.answer(_call, names(['Ayşe']));
      final read = app.container.listen(_names, (_, _) {});
      time.elapse(_blink);
      Object? error;
      app
          .read(_names.notifier)
          .change((now) => [...now, 'Can'], () async {
            await Future<void>.delayed(const Duration(seconds: 1));
            throw const ApiError(ApiErrorCode.forbidden, status: 403);
          })
          .then<void>((_) {}, onError: (Object e) => error = e);
      time.elapse(_blink);
      expect(shown(read), ['Ayşe', 'Can']);
      time.elapse(const Duration(seconds: 2));
      expect(shown(read), ['Ayşe']);
      expect(error, isA<ApiError>());
    });
  });

  group('what still waits in the outbox', () {
    void write(TestApp app, String name) => unawaited(
      app
          .read(outboxProvider)
          .add(
            queue: 'names',
            method: 'POST',
            path: '$familyPath/names',
            body: {'id': name, 'name': name},
          ),
    );

    testData('lies on top of the last answer, and only once', (time, app) {
      final onServer = ['Ayşe'];
      app.server
        ..on(_call, (_) => names([...onServer]))
        ..on('POST $familyPath/names', (request) {
          onServer.add((request.body! as Json)['name'] as String);
          return request.body;
        });
      final everything = <List<String>>[];
      app.container.listen(_names, (_, now) {
        if (now.valueOrNull case final value?) everything.add(value.value);
      });
      time.elapse(_blink);
      app.setOnline(false);
      write(app, 'Can');
      time.elapse(const Duration(seconds: 1));
      expect(everything.last, ['Ayşe', 'Can']);
      app.setOnline(true);
      time.elapse(const Duration(seconds: 5));
      expect(onServer, ['Ayşe', 'Can']);
      expect(everything.last, ['Ayşe', 'Can']);
      // It never flickered: neither twice nor gone for a moment.
      final since = everything.skipWhile((names) => names.length < 2);
      expect(since, everyElement(['Ayşe', 'Can']));
    });

    testData('disappears when the server refuses it', (time, app) {
      app.server
        ..answer(_call, names(['Ayşe']))
        ..on(
          'POST $familyPath/names',
          (_) => throw const FakeError(403, 'forbidden'),
        );
      final read = app.container.listen(_names, (_, _) {});
      time.elapse(_blink);
      write(app, 'Can');
      time.elapse(const Duration(seconds: 1));
      expect(shown(read), ['Ayşe']);
    });
  });
}
