import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/modules/modules.dart';

/// Opens links from notifications, widgets, the watch and the website. A link that
/// arrives before somebody is signed in waits.
class LinkOpener {
  LinkOpener(this._ref) {
    _ref.listen(stageProvider, (_, _) => _openWaiting());
  }

  final Ref _ref;
  String? _waiting;
  String? _last;
  DateTime? _lastAt;

  void open(String link) {
    final path = Links.parse(
      link,
      siteHost: _ref.read(appConfigProvider).siteBase.host,
    );
    if (path == null) return;
    // Android and our own native code may both report the same tap.
    final now = clock.now();
    final again =
        path == _last && now.difference(_lastAt!) < const Duration(seconds: 2);
    _last = path;
    _lastAt = now;
    if (again) return;
    _waiting = path;
    _openWaiting();
  }

  void _openWaiting() {
    final path = _waiting;
    if (path == null) return;
    final stage = _ref.read(stageProvider);
    final isIn = stage == AppStage.ready || stage == AppStage.simple;
    if (!isIn && gate(stage, path) != null) return;
    final isOut = stage == AppStage.signedOut || stage == AppStage.signInAgain;
    if (isOut && !_worksSignedOut(path)) return;
    // An invitation is looked at first and accepted after signing in: keep it.
    if (!isOut) _waiting = null;
    _show(path);
  }

  /// The SOS of somebody else has to be fetched, for that somebody has to sign in. One's
  /// own runs on this phone.
  bool _worksSignedOut(String path) {
    if (!path.startsWith('/sos/')) return true;
    final own = _ref.read(ownSosProvider).valueOrNull;
    return own != null && path == Links.sos(own.id);
  }

  void _show(String path) {
    final router = _ref.read(routerProvider);
    if (Links.isTab(path)) {
      router.go(path);
    } else if (router.state.uri.path != path) {
      unawaited(router.push(path));
    }
  }
}

final linkOpenerProvider = Provider<LinkOpener>(LinkOpener.new);
