// Plain buttons for every function of the native plugins, and a log. For
// developers; see packages/README.md.
import 'dart:async';

import 'package:fb_alert/fb_alert.dart';
import 'package:fb_core/fb_core.dart';
import 'package:fb_location/fb_location.dart';
import 'package:fb_wear/fb_wear.dart';
import 'package:fb_widget/fb_widget.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

void main() => runApp(const HarnessApp());

class HarnessApp extends StatelessWidget {
  const HarnessApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Harness',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorSchemeSeed: const Color(0xFF141E33),
      visualDensity: VisualDensity.compact,
    ),
    home: const HarnessPage(),
  );
}

class HarnessPage extends StatefulWidget {
  const HarnessPage({super.key});

  @override
  State<HarnessPage> createState() => _HarnessPageState();
}

class _HarnessPageState extends State<HarnessPage> with WidgetsBindingObserver {
  final _core = FbCore.instance;
  final _location = FbLocation.instance;
  final _alert = FbAlert.instance;

  final _apiBase = TextEditingController(text: 'http://10.0.2.2:8788');
  final _token = TextEditingController(text: 'mock-token');
  final _log = <String>[];
  final _subs = <StreamSubscription<Object?>>[];
  var _lang = 'tr';
  var _paused = false;
  LinkState? _link;
  Map<Guard, GuardState> _guards = {};
  String? _sosId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _listen('link', _core.link, (s) => setState(() => _link = s));
    _listen('event', _core.events, (e) {
      if (e is ProtectionChanged) setState(() => _guards = e.protection);
      if (e is LinkOpened) _command(e.link);
    });
    _listen('paused', _core.paused, (p) => setState(() => _paused = p));
    _listen('config', _core.configs.map((c) => 'version ${c['version']}'));
    _listen('location', _location.state);
    _listen('sos', _alert.sos.map((p) => p?.stage));
    unawaited(_refresh());
    unawaited(
      _run('launch link', () async {
        final link = await _core.takeLaunchLink();
        if (link != null) _command(link);
        return link;
      }),
    );
  }

  /// Commands from a terminal come as links, for example
  /// `adb shell am start -d fambrella://harness/configure`.
  void _command(String link) {
    if (!link.startsWith('/harness/')) return;
    final [_, _, name, ...rest] = link.split('/');
    final Future<Object?> Function()? call = switch (name) {
      'configure' => () {
        // A real phone needs the address of the computer: configure/192.168.1.20:8788
        if (rest.isNotEmpty) _apiBase.text = 'http://${rest.first}';
        return _configure();
      },
      'clear' => _core.clear,
      'elsewhere' => _core.signedOutElsewhere,
      'pause' => _core.pause,
      'resume' => _core.resume,
      'sync' => _core.syncNow,
      'diary' => _diary,
      'lang' => () => _setLang(rest.first),
      'open' => () => _core.setOpenLink('/${rest.join('/')}'),
      'private' => () => _core.keepPrivate(rest.first == 'on'),
      'bright' => () => _core.keepScreenOn(rest.first == 'on'),
      'fix' => () => _core.fix(Guard.values.byName(rest.first)),
      'app-settings' => _core.openAppSettings,
      _ => null,
    };
    if (call == null) return _say('unknown command $name');
    unawaited(_run(name, call));
  }

  Future<void> _setLang(String lang) {
    setState(() => _lang = lang);
    return _core.setLanguage(lang);
  }

  Future<String> _diary() async {
    final diary = await _core.linkDiary();
    for (final e in diary.take(40).toList().reversed) {
      _say('  $e');
    }
    return '${diary.length} entries';
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final s in _subs) {
      unawaited(s.cancel());
    }
    _apiBase.dispose();
    _token.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_refresh());
  }

  void _listen<T>(String name, Stream<T> stream, [void Function(T)? also]) {
    _subs.add(
      stream.listen((value) {
        also?.call(value);
        _say('$name: $value');
      }, onError: (Object e) => _say('$name: ${_error(e)}')),
    );
  }

  void _say(String line) {
    final now = DateTime.now().toIso8601String().substring(11, 23);
    debugPrint('HARNESS $line');
    if (mounted) setState(() => _log.insert(0, '$now  $line'));
  }

  static String _error(Object e) => switch (e) {
    MissingPluginException() => 'not built yet',
    PlatformException(:final code, :final message) => 'error $code: $message',
    _ => '$e',
  };

  Future<void> _run(String name, Future<Object?> Function() call) async {
    try {
      final result = await call();
      _say(result == null ? '$name: done' : '$name: $result');
    } on Object catch (e) {
      _say('$name: ${_error(e)}');
    }
  }

  Future<void> _refresh() async {
    try {
      final guards = await _core.protection();
      if (mounted) setState(() => _guards = guards);
    } on Object catch (e) {
      _say('protection: ${_error(e)}');
    }
  }

  Future<void> _configure() => _core.configure(
    DeviceSession(
      apiBase: _apiBase.text.trim(),
      deviceId: 'harness',
      deviceToken: _token.text.trim(),
      lang: _lang,
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Column(
        children: [
          Expanded(
            flex: 3,
            child: ListView(
              padding: const EdgeInsets.all(12),
              children: [
                Text(
                  '${_link ?? 'link unknown'}',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                _section('fb_core', [
                  _button('configure', _configure),
                  _button('clear', _core.clear),
                  _button('syncNow', _core.syncNow),
                  _button('config', () async {
                    final c = await _core.config();
                    return c == null
                        ? 'none'
                        : 'version ${c['version']}, ${c.keys.join(' ')}';
                  }),
                  _button('linkDiary', _diary),
                  if (_paused)
                    _button('resume', _core.resume)
                  else
                    _button('pause', _core.pause),
                  _button('takeLaunchLink', _core.takeLaunchLink),
                  _button('reportActivity', _core.reportActivity),
                  _button(
                    'cancel chat',
                    () => _core.cancelNotification('chat:c-1'),
                  ),
                ]),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final l in const [
                      'tr',
                      'en',
                      'fr',
                      'de',
                      'es',
                      'pt',
                      'ar',
                    ])
                      ChoiceChip(
                        label: Text(l),
                        selected: _lang == l,
                        onSelected: (_) =>
                            _run('setLanguage $l', () => _setLang(l)),
                      ),
                  ],
                ),
                _section('guards (tap to fix)', [
                  for (final g in Guard.values)
                    OutlinedButton(
                      onPressed: () => _run('fix ${g.name}', () async {
                        final step = await _core.nextStep(g);
                        await _core.fix(g);
                        await _refresh();
                        return '${step.name}, now ${_guards[g]?.name}';
                      }),
                      child: Text('${g.name}: ${_guards[g]?.name ?? '?'}'),
                    ),
                ]),
                _section('fb_location', [
                  _button('refresh', _location.refresh),
                  _button('current', () async {
                    final p = await _location.current();
                    return p == null
                        ? 'no position'
                        : '${p.lat}, ${p.lng} ±${p.accuracy} m';
                  }),
                ]),
                _section('fb_alert', [
                  _button('SOS', () => _startSos(SosKind.sos)),
                  _button('silent SOS', () => _startSos(SosKind.silent)),
                  _button('end: safe', () => _endSos(mistake: false)),
                  _button('end: mistake', () => _endSos(mistake: true)),
                  _button('testSiren', _alert.testSiren),
                  _button('stopSound', _alert.stopSound),
                  _button('emergencyNumber', _alert.emergencyNumber),
                  _button('dialEmergency', _alert.dialEmergency),
                  _button(
                    'crash drill',
                    () => _alert.startCrashCountdown(drill: true),
                  ),
                ]),
                _section('fb_widget, fb_wear', [
                  _button('widget refresh', FbWidget.instance.refresh),
                  _button('watch state', FbWear.instance.state),
                ]),
                const SizedBox(height: 8),
                TextField(
                  controller: _apiBase,
                  decoration: const InputDecoration(labelText: 'apiBase'),
                ),
                TextField(
                  controller: _token,
                  decoration: const InputDecoration(labelText: 'device token'),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            flex: 2,
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: _log.length,
              itemBuilder: (_, i) => Text(
                _log[i],
                style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Future<String> _startSos(SosKind kind) async =>
      _sosId = await _alert.startSos(kind: kind);

  Future<void> _endSos({required bool mistake}) async {
    if (_sosId case final id?) await _alert.endSos(id, mistake: mistake);
  }

  Widget _button(String name, Future<Object?> Function() call) =>
      FilledButton.tonal(onPressed: () => _run(name, call), child: Text(name));

  Widget _section(String title, List<Widget> children) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Theme.of(context).textTheme.titleSmall),
        Wrap(spacing: 6, runSpacing: 2, children: children),
      ],
    ),
  );
}
