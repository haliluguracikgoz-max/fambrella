import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fb_core/fb_core.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('online.fambrella/core');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <MethodCall>[];

  void answer(Object? Function(MethodCall) handler) {
    messenger.setMockMethodCallHandler(methods, (call) async {
      calls.add(call);
      return handler(call);
    });
  }

  setUp(calls.clear);
  tearDown(() => messenger.setMockMethodCallHandler(methods, null));

  test('configure hands over the session', () async {
    answer((_) => null);
    await FbCore.instance.configure(
      const DeviceSession(
        apiBase: 'http://10.0.2.2:8788',
        deviceId: 'd1',
        deviceToken: 'secret',
        lang: 'tr',
      ),
    );
    expect(calls.single.method, 'configure');
    expect(
      (calls.single.arguments as Map<Object?, Object?>)['deviceToken'],
      'secret',
    );
  });

  test('a session never prints its token', () {
    const session = DeviceSession(
      apiBase: 'http://x',
      deviceId: 'd1',
      deviceToken: 'secret',
      lang: 'tr',
    );
    expect('$session', isNot(contains('secret')));
  });

  test('protection skips names it does not know', () async {
    answer(
      (_) => jsonEncode({
        'battery': 'missing',
        'sms': 'unavailable',
        'notifications': 'ok',
        'somethingNew': 'ok',
        'unused': 'whoKnows',
      }),
    );
    expect(await FbCore.instance.protection(), {
      Guard.notifications: GuardState.ok,
      Guard.battery: GuardState.missing,
      Guard.sms: GuardState.unavailable,
    });
  });

  test('guards and link reasons have the same names in Kotlin', () {
    final kotlin = File(
      'android/src/main/kotlin/online/fambrella/core/FbCoreApi.kt',
    ).readAsStringSync();
    Set<String> ids(String name) {
      final body = kotlin.split('enum class $name(').last.split('\n}').first;
      return {
        for (final m in RegExp(
          r'^\s+\w+\("(\w+)"\)',
          multiLine: true,
        ).allMatches(body))
          m.group(1)!,
      };
    }

    expect(ids('Guard'), Guard.values.map((g) => g.name).toSet());
    expect(ids('LinkReason'), LinkReason.values.map((r) => r.name).toSet());
  });

  test('the open page goes over as it is, also when there is none', () async {
    answer((_) => null);
    await FbCore.instance.setOpenLink('/chat/1');
    await FbCore.instance.setOpenLink(null);
    expect(calls.map((c) => c.method).toSet(), {'setOpenLink'});
    expect(calls.map((c) => c.arguments), ['/chat/1', null]);
  });

  test('reminders are answered and put off by id', () async {
    answer((_) => null);
    await FbCore.instance.snoozeReminder('dose:m-1:1798617600000');
    await FbCore.instance.snoozeReminder('r-1', minutes: 5);
    await FbCore.instance.reminderDone('dose:m-1:1798617600000');
    expect(calls.map((c) => '${c.method} ${c.arguments}'), [
      'snoozeReminder {id: dose:m-1:1798617600000, minutes: 10}',
      'snoozeReminder {id: r-1, minutes: 5}',
      'reminderDone dose:m-1:1798617600000',
    ]);
  });

  test('the app can ask whether the server signed this phone out', () async {
    answer((_) => true);
    expect(await FbCore.instance.signedOutElsewhere(), isTrue);
    // An older native part has no answer. That must not send anybody to sign-in.
    answer((_) => null);
    expect(await FbCore.instance.signedOutElsewhere(), isFalse);
    expect(calls.map((c) => c.method).toSet(), {'signedOutElsewhere'});
  });

  test('a page can stay unreadable in the list of recent apps', () async {
    answer((_) => null);
    await FbCore.instance.keepPrivate(true);
    await FbCore.instance.keepPrivate(false);
    expect(calls.map((c) => '${c.method} ${c.arguments}'), [
      'keepPrivate true',
      'keepPrivate false',
    ]);
  });

  test('a page can keep the screen on', () async {
    answer((_) => null);
    await FbCore.instance.keepScreenOn(true);
    await FbCore.instance.keepScreenOn(false);
    expect(calls.map((c) => '${c.method} ${c.arguments}'), [
      'keepScreenOn true',
      'keepScreenOn false',
    ]);
  });

  test('events are read by kind and unknown ones are ignored', () {
    expect(
      FbCore.parseEvent({'kind': 'link', 'link': '/sos/1'}),
      isA<LinkOpened>().having((e) => e.link, 'link', '/sos/1'),
    );
    expect(
      FbCore.parseEvent({
        'kind': 'envelope',
        'envelope': {'id': '1', 'type': 'siren.start'},
      }),
      isA<EnvelopeReceived>().having((e) => e.type, 'type', 'siren.start'),
    );
    expect(FbCore.parseEvent({'kind': 'revoked'}), isA<SessionRevoked>());
    expect(FbCore.parseEvent({'kind': 'somethingNew'}), isNull);
  });

  test('link state keeps the reason and survives unknown ones', () {
    final down = LinkState.fromJson({
      'connected': false,
      'since': '2026-12-30T09:00:00.000Z',
      'reason': 'noNetwork',
    });
    expect(down.reason, LinkReason.noNetwork);
    expect(down.since.toUtc(), DateTime.utc(2026, 12, 30, 9));
    final unknown = LinkState.fromJson({'connected': false, 'reason': 'new'});
    expect(unknown.reason, isNull);
  });

  test(
    'paused starts with the present state and follows every change',
    () async {
      answer((call) => call.method == 'paused' ? true : null);
      const events = EventChannel('online.fambrella/core/events');
      messenger.setMockStreamHandler(
        events,
        MockStreamHandler.inline(
          onListen: (_, sink) => Timer(const Duration(milliseconds: 50), () {
            sink.success(jsonEncode({'kind': 'paused', 'paused': false}));
          }),
        ),
      );
      addTearDown(() => messenger.setMockStreamHandler(events, null));
      expect(await FbCore.instance.paused.take(2).toList(), [true, false]);
    },
  );

  test('how far the clock of the phone is off, now and later', () async {
    answer((call) => call.method == 'clockAhead' ? -600000 : null);
    const events = EventChannel('online.fambrella/core/events');
    messenger.setMockStreamHandler(
      events,
      MockStreamHandler.inline(
        onListen: (_, sink) => Timer(const Duration(milliseconds: 50), () {
          sink.success(jsonEncode({'kind': 'clockAhead', 'ms': 1500}));
        }),
      ),
    );
    addTearDown(() => messenger.setMockStreamHandler(events, null));
    expect(await FbCore.instance.clockAhead.take(2).toList(), const [
      Duration(minutes: -10),
      Duration(milliseconds: 1500),
    ]);
  });
}
