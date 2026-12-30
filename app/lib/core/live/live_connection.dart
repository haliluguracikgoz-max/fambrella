import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

/// Something changed on the server, see "Live connection for screens" in
/// `docs/api/core.md`.
@immutable
class LiveEvent {
  const LiveEvent({
    required this.type,
    this.familyId,
    this.at,
    this.data = const {},
  });

  factory LiveEvent.fromJson(Json json) => LiveEvent(
    type: json.str('type'),
    familyId: json.strOrNull('familyId'),
    at: json.timeOrNull('at'),
    data: json['data'] is Json ? json['data'] as Json : const {},
  );

  /// `member.changed`, `location.updated`, …
  final String type;
  final String? familyId;
  final DateTime? at;
  final Json data;

  @override
  String toString() => 'LiveEvent($type)';
}

enum LiveStatus {
  /// Nobody is signed in or the app is in the background.
  off,
  connecting,
  ready,

  /// Lost; the next try is already planned.
  waiting,
}

typedef ChannelOpener = WebSocketChannel Function(Uri url);

/// Keeps one WebSocket open while the app is on screen. It only says what changed;
/// after a gap, [resyncs] tells everybody to look again.
class LiveConnection {
  LiveConnection({
    required Uri url,
    required Future<String?> Function({bool force}) token,
    bool Function()? isSomebodyHere,
    ChannelOpener open = _openChannel,
    Random? random,
  }) : _url = url,
       _token = token,
       _isSomebodyHere = isSomebodyHere ?? _always,
       _open = open,
       _random = random ?? Random();

  final Uri _url;

  /// A valid access token; `force` asks for a new one.
  final Future<String?> Function({bool force}) _token;

  /// See `LastTouch`.
  final bool Function() _isSomebodyHere;
  final ChannelOpener _open;
  final Random _random;

  static bool _always() => true;

  final _events = StreamController<LiveEvent>.broadcast();
  final _resyncs = StreamController<void>.broadcast();
  final _status = ValueNotifier(LiveStatus.off);
  final _watched = <String>{};

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _incoming;
  Timer? _retry;
  Timer? _patience;
  Timer? _watchTimer;
  DateTime? _readySince;
  bool _wanted = false;
  bool _wasReady = false;
  bool _tokenRefused = false;
  int _attempt = 0;
  int _generation = 0;

  static const _steps = [1, 2, 4, 8, 15, 30];

  /// Something that takes the connection but never says `ready` is not our server.
  static const _readyWithin = Duration(seconds: 15);

  /// A connection that breaks sooner does not count as a success, so that a server in
  /// trouble is not asked every second.
  static const _stable = Duration(seconds: 10);

  Stream<LiveEvent> get events => _events.stream;

  /// The connection is back after a gap: what is on screen may be old.
  Stream<void> get resyncs => _resyncs.stream;
  ValueListenable<LiveStatus> get status => _status;

  static WebSocketChannel _openChannel(Uri url) => IOWebSocketChannel.connect(
    url,
    // Notices a dead connection by itself.
    pingInterval: const Duration(seconds: 25),
    connectTimeout: const Duration(seconds: 10),
  );

  void start() {
    if (_wanted) return;
    _wanted = true;
    _attempt = 0;
    unawaited(_connect());
  }

  void stop() {
    _wanted = false;
    _close();
    _status.value = LiveStatus.off;
  }

  /// The network is back or the app is on screen again: do not wait any longer.
  void retryNow() {
    if (!_wanted || _status.value != LiveStatus.waiting) return;
    _attempt = 0;
    unawaited(_connect());
  }

  /// While the map is visible: asks the phones of the family for fresh positions. Nobody
  /// has to repeat it, and it rests by itself while nobody touches the screen.
  void watchFamily(String familyId, {required bool on}) {
    if (on) {
      _watched.add(familyId);
      _sendWatched();
    } else if (_watched.remove(familyId)) {
      _send({'type': 'watch', 'familyId': familyId, 'on': false});
    }
    _watchTimer?.cancel();
    _watchTimer = _watched.isEmpty
        ? null
        : Timer.periodic(const Duration(seconds: 30), (_) => _sendWatched());
  }

  /// Somebody touches the screen again after a while.
  void somebodyIsBack() => _sendWatched();

  void typing(String conversationId) =>
      _send({'type': 'typing', 'conversationId': conversationId});

  void dispose() {
    stop();
    _watchTimer?.cancel();
    _events.close();
    _resyncs.close();
    _status.dispose();
  }

  Future<void> _connect() async {
    _close();
    final generation = ++_generation;
    bool stale() => !_wanted || generation != _generation;
    _status.value = LiveStatus.connecting;
    try {
      final token = await _token(force: _tokenRefused);
      _tokenRefused = false;
      if (stale()) return;
      if (token == null) {
        stop();
        return;
      }
      final channel = _channel = _open(_url);
      await channel.ready;
      if (stale()) {
        unawaited(channel.sink.close());
        return;
      }
      _incoming = channel.stream.listen(
        _onMessage,
        onError: (Object _) => _lost(),
        onDone: () {
          // 4401: the token was not accepted.
          if (channel.closeCode == 4401) _tokenRefused = true;
          _lost();
        },
        cancelOnError: true,
      );
      channel.sink.add(jsonEncode({'type': 'auth', 'token': token}));
      _patience = Timer(_readyWithin, _lost);
    } on Object {
      if (!stale()) _lost();
    }
  }

  void _onMessage(dynamic message) {
    final Object? json;
    try {
      json = jsonDecode(message as String);
    } on FormatException {
      return;
    }
    if (json is! Json || json['type'] is! String) return;
    if (json['type'] == 'ready') {
      _patience?.cancel();
      _readySince = clock.now();
      _status.value = LiveStatus.ready;
      if (_wasReady) _resyncs.add(null);
      _wasReady = true;
      _sendWatched();
    } else if (json['type'] != 'pong') {
      _events.add(LiveEvent.fromJson(json));
    }
  }

  void _lost() {
    final since = _readySince;
    if (since != null && clock.now().difference(since) >= _stable) _attempt = 0;
    _close();
    if (!_wanted) return;
    _status.value = LiveStatus.waiting;
    final base = _steps[min(_attempt, _steps.length - 1)] * 1000;
    _attempt++;
    // Not everybody at the same moment after a restart of the server.
    final delay = base + _random.nextInt(base ~/ 2 + 1);
    _retry = Timer(Duration(milliseconds: delay), _connect);
  }

  void _close() {
    _retry?.cancel();
    _retry = null;
    _patience?.cancel();
    _patience = null;
    _readySince = null;
    unawaited(_incoming?.cancel());
    _incoming = null;
    unawaited(_channel?.sink.close());
    _channel = null;
  }

  void _sendWatched() {
    if (!_isSomebodyHere()) return;
    for (final familyId in _watched) {
      _send({'type': 'watch', 'familyId': familyId, 'on': true});
    }
  }

  void _send(Json message) {
    if (_status.value != LiveStatus.ready) return;
    _channel?.sink.add(jsonEncode(message));
  }
}
