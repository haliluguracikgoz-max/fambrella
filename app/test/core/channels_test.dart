import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:fambrella/core/map/map_proof.dart';
import 'package:fb_alert/fb_alert.dart';
import 'package:fb_core/fb_core.dart';
import 'package:fb_location/fb_location.dart';
import 'package:fb_wear/fb_wear.dart';
import 'package:fb_widget/fb_widget.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/contract.dart';

/// Dart and Kotlin meet only on a real phone: no compiler and no other test sees both.
/// So the real Dart side says everything it can say, and what arrives is held against the
/// source of the Kotlin side.
const _packages = '../packages';

String _source(String package, String file) => Directory('$_packages/$package')
    .listSync(recursive: true)
    .whereType<File>()
    .firstWhere((one) => one.uri.pathSegments.last == file)
    .readAsStringSync()
    .replaceAll('\r\n', '\n');

/// From [anchor] to the brace that closes the first one after it.
String _block(String text, String anchor) {
  final start = text.indexOf(anchor);
  if (start < 0) fail('"$anchor" is gone. Tell this test how it is called now');
  var depth = 0;
  for (var i = text.indexOf('{', start); i < text.length; i++) {
    if (text[i] == '{') depth++;
    if (text[i] == '}' && --depth == 0) return text.substring(start, i + 1);
  }
  fail('"$anchor" never ends');
}

Set<String> _found(String pattern, String text) => {
  for (final match in RegExp(pattern, multiLine: true).allMatches(text))
    match[1]!,
};

/// The ids of a Kotlin enum.
Set<String> _ids(String text, String name) =>
    _found(r'\w+\("(\w+)"\)', _block(text, 'enum class $name('));

/// One channel: its name and what the native code does with each call.
typedef _Channel = ({String name, Map<String, String> branches});

_Channel _channel(String package, String plugin, String name) {
  final kotlin = _source(package, plugin);
  if (!kotlin.contains('"online.fambrella/$name"')) {
    throw StateError('$plugin does not listen to online.fambrella/$name');
  }
  final handler = kotlin.substring(kotlin.indexOf('onMethodCall'));
  return (
    name: 'online.fambrella/$name',
    branches: {
      for (final match in RegExp(
        r'^ {8,12}"(\w+)" -> (.*?)(?=^ {8,12}("\w+"|else) ->)',
        multiLine: true,
        dotAll: true,
      ).allMatches(handler))
        match[1]!: match[2]!,
      // With one call only there is nothing to choose from.
      for (final only in _found(r'call\.method != "(\w+)"', handler)) only: '',
    },
  );
}

/// Why Kotlin could not read [sent] in [branch]. Null when it can.
String? _problem(Object? sent, String branch) {
  final names = _found(r'(?:need|argument(?:<\w+>)?)\("(\w+)"\)', branch);
  if (names.isNotEmpty) {
    if (sent is! Map) return 'Kotlin wants $names and gets $sent';
    final keys = sent.keys.toSet();
    if (keys.length != names.length || !keys.containsAll(names)) {
      return 'Kotlin wants $names and gets $keys';
    }
    for (final MapEntry(:key, :value) in sent.entries) {
      final fits = switch (RegExp(
        '(need|argument<(\\w+)>)\\("$key"\\)',
      ).firstMatch(branch)) {
        final match? when match[1] == 'need' || match[2] == 'String' =>
          value is String,
        final match? when match[2] == 'Boolean' => value is bool,
        final match? when match[2] == 'Int' => value is int,
        _ => value is String?,
      };
      if (!fits) return '"$key" is ${value.runtimeType} in Dart';
    }
    return null;
  }
  final fits = switch (branch) {
    _ when branch.contains('call.guard()') =>
      Guard.values.asNameMap()[sent] != null,
    _ when branch.contains('arguments as String?') => sent is String?,
    _ when branch.contains('arguments as String') => sent is String,
    _ when branch.contains('arguments as Boolean') => sent is bool,
    _ when branch.contains('arguments == true') => sent is bool,
    _ when RegExp(r'arguments as\?? Number').hasMatch(branch) => sent is int,
    _ when branch.contains('arguments') => false,
    _ => sent == null,
  };
  return fits ? null : 'Dart sends ${sent.runtimeType}, Kotlin says: $branch';
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final core = _channel('fb_core', 'FbCorePlugin.kt', 'core');
  final alert = _channel('fb_alert', 'FbAlertPlugin.kt', 'alert');
  final location = _channel('fb_location', 'FbLocationPlugin.kt', 'location');
  final wear = _channel('fb_wear', 'FbWearPlugin.kt', 'wear');
  final widget = _channel('fb_widget', 'FbWidgetPlugin.kt', 'widget');

  test('every call of Dart arrives in Kotlin as Kotlin reads it', () async {
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final said = <String, Set<String>>{};
    final problems = <String>[];
    for (final channel in [core, alert, location, wear, widget]) {
      said[channel.name] = {};
      final methods = MethodChannel(channel.name);
      messenger.setMockMethodCallHandler(methods, (call) async {
        said[channel.name]!.add(call.method);
        final branch = channel.branches[call.method];
        final problem = branch == null
            ? 'Kotlin does not know it'
            : _problem(call.arguments, branch);
        if (problem != null) problems.add('${call.method}: $problem');
        return switch (call.method) {
          'startSos' || 'emergencyNumber' => '1',
          'paused' => false,
          _ => null,
        };
      });
      addTearDown(() => messenger.setMockMethodCallHandler(methods, null));
    }
    for (final stream in ['core/events', 'alert/sos', 'location/state']) {
      final events = EventChannel('online.fambrella/$stream');
      messenger.setMockStreamHandler(
        events,
        MockStreamHandler.inline(onListen: (_, _) {}),
      );
      addTearDown(() => messenger.setMockStreamHandler(events, null));
    }

    final phone = FbCore.instance;
    await phone.configure(
      const DeviceSession(
        apiBase: 'https://api.example.com',
        deviceId: 'device',
        deviceToken: 'token',
        lang: 'tr',
      ),
    );
    await phone.setLanguage('ar');
    await phone.clear();
    await phone.signedOutElsewhere();
    await phone.pause();
    await phone.resume();
    for (final stream in [
      phone.paused,
      phone.clockAhead,
      phone.link,
      phone.configs,
    ]) {
      final listening = stream.listen((_) {});
      await pumpEventQueue();
      await listening.cancel();
    }
    await phone.linkDiary();
    await phone.syncNow();
    await phone.takeLaunchLink();
    await phone.cancelNotification('sos:1');
    await phone.snoozeReminder('dose:1');
    await phone.reminderDone('dose:1');
    await phone.setOpenLink('/home');
    await phone.setOpenLink(null);
    await phone.keepPrivate(true);
    await phone.keepScreenOn(true);
    await phone.protection();
    await phone.nextStep(Guard.battery);
    await phone.fix(Guard.battery);
    await phone.openAppSettings();
    await phone.backgroundLocationLabel();
    await phone.reportActivity();

    await FbAlert.instance.startSos(kind: SosKind.sos);
    await FbAlert.instance.startSos(kind: SosKind.silent, note: 'Kapı');
    await FbAlert.instance.endSos('sos', mistake: true);
    await FbAlert.instance.testSiren();
    await FbAlert.instance.stopSound();
    await FbAlert.instance.emergencyNumber();
    await FbAlert.instance.dialEmergency();
    await FbAlert.instance.sosPage(isOpen: true);
    await FbAlert.instance.startCrashCountdown(drill: true);
    await FbAlert.instance.confirmOwner();

    await FbLocation.instance.refresh();
    await FbLocation.instance.current();
    await FbWear.instance.state();
    await FbWidget.instance.refresh();

    expect(problems, isEmpty);
    // Whoever adds a call on either side adds it to this test.
    expect(said, {
      for (final channel in [core, alert, location, wear, widget])
        channel.name: channel.branches.keys.toSet(),
    });
  });

  test('the app itself asks for the colours of the map', () async {
    final kotlin = File(
      'android/app/src/main/kotlin/online/fambrella/app/MainActivity.kt',
    ).readAsStringSync();
    MethodCall? call;
    const channel = MethodChannel('fambrella/map');
    expect(kotlin, contains('"${channel.name}"'));
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          ..setMockMethodCallHandler(channel, (one) async {
            call = one;
            return [
              Int32List.fromList([1, 2]),
            ];
          });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final colours = await container.read(readMapProvider)(
      const Size(100, 200),
      [const Offset(1, 2)],
    );
    expect(colours, [
      [1, 2],
    ]);
    expect(kotlin, contains('call.method != "${call!.method}"'));
    expect(
      {
        for (final MapEntry(:key, :value) in (call!.arguments as Map).entries)
          key: switch (value) {
            int() => 'Int',
            Int32List() => 'IntArray',
            _ => '${value.runtimeType}',
          },
      },
      {
        for (final match in RegExp(
          r'argument<(\w+)>\("(\w+)"\)',
        ).allMatches(kotlin))
          match[2]: match[1],
      },
    );
  });

  test('Kotlin answers with what Dart expects', () {
    String kotlin(String package) => [
      for (final file in Directory(
        '$_packages/$package/android/src/main',
      ).listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.kt')) file.readAsStringSync(),
    ].join('\n');
    // Android can only send what its codec knows. An enum by mistake would arrive as an
    // error, and only on a phone.
    final answers = {
      'fb_core': [
        r'fun signedOutElsewhere\(\): Boolean\b',
        r'val paused: StateFlow<Boolean>',
        r'val clockAhead: StateFlow<Long>',
        r'fun take\(\): String\?',
        r'fun backgroundLocationLabel\(\): String\?',
        r'fun nextStep\(guard: Guard\): String\b',
      ],
      'fb_alert': [
        r'fun startSos\(.*\): String\b',
        r'fun emergencyNumber\(\): String\b',
      ],
      'fb_location': [r'fun toJson\(\): String\b'],
      'fb_wear': [r'suspend fun state\(\): String\b'],
    };
    for (final MapEntry(key: package, value: patterns) in answers.entries) {
      final text = kotlin(package);
      for (final pattern in patterns) {
        expect(RegExp(pattern).hasMatch(text), isTrue, reason: pattern);
      }
    }
    for (final branch in ['linkState', 'linkDiary', 'config', 'protection']) {
      expect(core.branches[branch], contains('toString()'), reason: branch);
    }
    expect(alert.branches['confirmOwner'], contains('.id'));
    expect(location.branches['current'], contains('toString()'));
  });

  test('the words of both sides are the same', () {
    final api = _source('fb_core', 'FbCoreApi.kt');
    final own = _source('fb_alert', 'OwnerLock.kt');
    final view = _source('fb_alert', 'SosView.kt');
    final outlook =
        _source('fb_location', 'FbLocationPlugin.kt').contains('hub.outlook')
        ? Directory('$_packages/fb_location/android/src/main')
              .listSync(recursive: true)
              .whereType<File>()
              .map((file) => file.readAsStringSync())
              .firstWhere((text) => text.contains('const val PAUSED'))
        : fail('The state of the location comes from somewhere else now');
    Set<String> names(List<Enum> values) => {for (final v in values) v.name};

    expect(_ids(api, 'Guard'), names(Guard.values));
    expect(_ids(api, 'GuardState'), names(GuardState.values));
    expect(_ids(api, 'LinkReason'), names(LinkReason.values));
    expect(_ids(api, 'SosKind'), names(SosKind.values));
    expect(_ids(own, 'OwnerCheck'), names(OwnerCheck.values));
    expect(
      _found(
        r'"(\w+)"',
        _block(_source('fb_core', 'GuardsImpl.kt'), 'fun nextStep'),
      ),
      names(GuardStep.values),
    );
    expect(
      _found(
        r'-> "(\w+)"',
        _block(_source('fb_wear', 'WatchPhone.kt'), 'fun state'),
      ),
      names(WatchState.values),
    );
    expect(
      _found(r'"(\w+)"', RegExp(r'put\("stage", (.*)\)').firstMatch(view)![1]!),
      names(SosStage.values),
    );
    expect(
      _found(r'"(\w+)"', _block(view, 'private fun state(')),
      names(SosSmsState.values),
    );
    final modes = _found(
      r'"(\w+)"',
      outlook.substring(outlook.indexOf('const val OFF')),
    );
    expect(modes, containsAll(names(TrackingMode.values)));
    final reasons = names(PauseReason.values);
    expect(
      _found(
        r'"(\w+)"',
        Directory('$_packages/fb_location/android/src/main')
            .listSync(recursive: true)
            .whereType<File>()
            .map((file) => file.readAsStringSync())
            .join('\n'),
      ),
      containsAll(reasons),
    );
    expect(
      modes.difference(names(TrackingMode.values)).difference(reasons),
      isEmpty,
    );
  });

  test('what Kotlin writes as JSON is what Dart reads', () {
    /// The names Dart looks up while it reads these classes.
    Set<String> reads(String file, List<String> classes) => {
      for (final name in classes)
        ..._found(
          r"json\['(\w+)'\]",
          File('$_packages/$file')
              .readAsStringSync()
              .replaceAll('\r\n', '\n')
              .split('factory $name.fromJson')
              .last
              .split('\n  );')
              .first,
        ),
    };
    Set<String> writes(String kotlin) =>
        _found(r'put(?:JsonArray|JsonObject)?\("(\w+)"', kotlin);

    final plugin = _source('fb_core', 'FbCorePlugin.kt');
    const link = 'fb_core/lib/src/link.dart';
    expect(
      reads(link, ['LinkState']),
      writes(_block(plugin, 'fun json(state: LinkState)')),
    );
    expect(
      reads(link, ['LinkDiaryEntry']),
      writes(_block(plugin, '"linkDiary" ->')),
    );
    expect(
      reads('fb_alert/lib/fb_alert.dart', [
        'SosProgress',
        'SosSms',
        'SosUnreached',
      ]),
      writes(_block(_source('fb_alert', 'SosView.kt'), 'fun json(')),
    );
    expect(
      reads('fb_location/lib/fb_location.dart', ['LocPoint']),
      writes(
        _block(
          _source('fb_core', 'Models.kt').split('data class LocPoint(').last,
          'fun toJson()',
        ),
      ),
    );
    final events = _block(plugin, 'override fun onListen');
    final dart = File(
      '$_packages/fb_core/lib/src/fb_core.dart',
    ).readAsStringSync();
    expect({
      ..._found(r"^    '(\w+)' => ", dart),
      ..._found(r"_withCurrent\(\s*'(\w+)'", dart),
    }, _found(r'tell\("(\w+)"', events));
    expect(_found(r"\bm\['(\w+)'\]", dart), writes(events));
  });

  test('every call of the native code exists on the server', () {
    final calls = <String>{
      for (final file in Directory(
        _packages,
      ).listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.kt') &&
            file.path.contains(RegExp(r'[\\/]src[\\/]main[\\/]')))
          ..._found(r'"(/device/[^"]*)"', file.readAsStringSync()),
    };
    expect(calls, contains('/device/sos'));
    final unknown = [
      for (final call in calls)
        if (call != '/device/ws' &&
            !Contract.ours.knows(
              call.replaceAll(RegExp(r'\$\w+|\$\{.*?\}'), 'x'),
            ))
          call,
    ];
    expect(unknown, isEmpty, reason: jsonEncode(unknown));
  });

  test('what Kotlin reads from an envelope is what the server puts in', () {
    final kotlin = [
      for (final file in Directory(
        _packages,
      ).listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.kt') &&
            file.uri.pathSegments.contains('main') &&
            file.uri.pathSegments.contains('android'))
          file.readAsStringSync(),
    ].join('\n');
    final sent = Contract.ours.envelopes;
    // An alarm that this phone rings by itself.
    bool isOwn(String type) => type.startsWith('reminder');
    const own = {'id', 'expiresAt'};

    final read = _found(r'\bdata\??\.\w+\("(\w+)"\)', kotlin);
    expect(read, containsAll(['sosId', 'version', 'okToken']));
    expect(
      read.difference({for (final names in sent.values) ...names, ...own}),
      isEmpty,
      reason: 'nobody sends these',
    );
    final live = _block(kotlin, 'data class LiveRequest(');
    expect(sent['live.start'], isNotEmpty);
    for (final name in sent['live.start']!) {
      expect(live, contains('"$name"'));
    }

    final types = _found(
      r'const val \w+ = "(\w+\.\w+)"',
      _block(kotlin, 'object AlertTypes'),
    );
    expect(types, contains('sos.start'));
    expect(
      types.where((type) => !isOwn(type) && !sent.containsKey(type)),
      isEmpty,
    );
  });
}
