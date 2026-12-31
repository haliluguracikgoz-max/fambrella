import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fambrella/core/api/json.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/contract.dart';

/// The native plugins are proved on a phone against a server that somebody has written by
/// hand, `packages/harness/mock-server.mjs`. What it says has to be what the real one says.
void main() {
  test('the invented server of the plugins speaks like the real one', () async {
    final free = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    final port = free.port;
    await free.close();
    final node = await Process.start(
      'node',
      ['../packages/harness/mock-server.mjs'],
      environment: {'PORT': '$port'},
    );
    final errors = node.stderr.transform(utf8.decoder).join();
    addTearDown(node.kill);
    // Read to the end: it dies when nobody listens to it any more.
    final ready = Completer<void>();
    node.stdout.transform(utf8.decoder).listen((text) {
      if (text.contains(':$port') && !ready.isCompleted) ready.complete();
    });
    await ready.future.timeout(const Duration(seconds: 30));

    final http = HttpClient();
    addTearDown(() => http.close(force: true));
    Future<Object?> call(String method, String path, [Object? body]) async {
      final request =
          await http.open(
              method,
              InternetAddress.loopbackIPv4.address,
              port,
              path,
            )
            ..headers.set('authorization', 'Device token')
            ..headers.contentType = ContentType.json;
      if (body != null) request.write(jsonEncode(body));
      final answer = await request.close();
      final text = await utf8.decodeStream(answer);
      return text.isEmpty ? null : jsonDecode(text);
    }

    final problems = <String>{};
    final names =
        ((await call('POST', '/mock/send', {'template': '?'}))! as Json)
            .str('error')
            .split('one of ')
            .last
            .split(' ');
    expect(names, contains('sos.start'));
    for (final name in names) {
      // What an old app does with news it does not know: this one is wrong on purpose.
      if (name == 'unknown') continue;
      final envelope =
          (await call('GET', '/mock/template?name=$name'))! as Json;
      final type = envelope.str('type');
      problems.addAll([
        for (final problem in Contract.ours.answer('GET', '/device/envelopes', {
          'items': [envelope],
        }))
          '$name: $problem',
      ]);
      final known = Contract.ours.envelopes[type];
      if (known == null) {
        problems.add('$name: the server never sends "$type"');
        continue;
      }
      final data = (envelope['data'] as Json).keys.toSet();
      for (final extra in data.difference(known)) {
        problems.add('$name: the data of the server has no "$extra"');
      }
      for (final missing in Contract.ours.needed(type).difference(data)) {
        problems.add('$name: the data lacks "$missing"');
      }
    }
    for (final (method, path, body) in [
      ('GET', '/device/config', null),
      ('GET', '/device/envelopes', null),
      ('POST', '/device/heartbeat', <String, dynamic>{}),
      ('POST', '/device/locations', {'points': <Object>[]}),
      ('POST', '/device/actions', {'token': 'ok'}),
      ('POST', '/device/sos', {'id': 'sos'}),
      (
        'POST',
        '/device/checkins',
        {
          'id': 'ask',
          'memberIds': ['m-can'],
        },
      ),
    ]) {
      problems.addAll([
        for (final problem in Contract.ours.answer(
          method,
          path,
          await call(method, '/v1$path', body),
        ))
          '$method $path: $problem',
      ]);
    }
    node.kill();
    expect(problems, isEmpty, reason: problems.join('\n'));
    expect(await errors, isEmpty);
  });
}
