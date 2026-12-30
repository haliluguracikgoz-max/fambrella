import 'dart:async';

import 'package:clock/clock.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Opens links from notifications, widgets, the watch and the website. A link that
/// arrives before somebody is signed in waits.
class LinkOpener {
  LinkOpener(this._ref) {
    _ref
      ..listen(stageProvider, (before, _) {
        if (before == AppStage.opening) _holdOnToSos();
        _openLater();
      })
      // The page below has changed, perhaps to one a link may lie on.
      ..listen(pathProvider, (_, _) => _openLater())
      ..onDispose(() => _callOff?.call());
  }

  final Ref _ref;
  _Link? _waiting;
  _Link? _last;
  DateTime? _lastAt;
  VoidCallback? _callOff;

  void open(String link) {
    final path = Links.parse(
      link,
      siteHost: _ref.read(appConfigProvider).siteBase.host,
    );
    if (path == null) return;
    final found = (path: path, family: Links.familyIn(link));
    // Two quick taps on a notification are meant as one.
    final now = clock.now();
    final again =
        found == _last && now.difference(_lastAt!) < const Duration(seconds: 2);
    _last = found;
    _lastAt = now;
    if (again) return;
    _waiting = found;
    _openWaiting();
  }

  /// The tap was long ago: who has called for help since then keeps the page of it.
  void _openLater() {
    final waiting = _waiting;
    if (waiting == null) return;
    // check:ignore they are on that page already
    if (waiting.path == _ref.read(pathProvider)) return _openWaiting();
    _callOff ??= openByItself(_ref.read(routerProvider), () {
      _callOff = null;
      _openWaiting();
    });
  }

  void _openWaiting() {
    final waiting = _waiting;
    if (waiting == null) return;
    final path = waiting.path;
    final stage = _ref.read(stageProvider);
    final isIn = stage == AppStage.ready || stage == AppStage.simple;
    final invite = Links.inviteIn(path);
    if (invite != null && AppStage.firstMinutes.contains(stage)) {
      _waiting = null;
      _keep(invite, stage);
      return;
    }
    if (!isIn && gate(stage, path) != null) {
      // About a family that is over for them. It must not open later, in the next one.
      if (stage == AppStage.noFamily && waiting.family != null) _waiting = null;
      return;
    }
    final isOut = stage == AppStage.signedOut || stage == AppStage.signInAgain;
    if (isOut && !_worksSignedOut(path)) return;
    // The page of the sign-in, or whatever else is over now, must not stay below: Android
    // goes back to it, and nobody gets on from there.
    if (!_isBelowFine) {
      _ref.read(routerProvider).go(Links.home);
      // The first minutes ask the phone before they know their page. Then the link waits.
      if (!_isBelowFine) return;
    }
    _waiting = null;
    // With the big buttons another page stands for it.
    _show((path: gate(stage, path) ?? path, family: waiting.family));
  }

  /// Whether the page that all others lie on belongs to where somebody is now.
  bool get _isBelowFine {
    final pages = _ref.read(routerProvider).routerDelegate.currentConfiguration;
    return pages.isNotEmpty &&
        gate(_ref.read(stageProvider), pages.uri.path) == null;
  }

  /// An SOS is shown before the app has finished opening. When it has, everything on the
  /// screen is replaced, but this has to stay.
  void _holdOnToSos() {
    final path = _ref.read(pathProvider);
    if (path.startsWith('/sos/')) _waiting ??= (path: path, family: null);
  }

  /// Whoever is still in the first minutes sees who invites them, and joins when it is
  /// time for that, even if the app is closed meanwhile.
  void _keep(String invite, AppStage stage) {
    _ref.read(keptInviteProvider.notifier).keep(invite);
    if (stage != AppStage.signedOut) _ref.read(routerProvider).go(Links.start);
  }

  /// The SOS of somebody else has to be fetched, for that somebody has to sign in. One's
  /// own runs on this phone.
  bool _worksSignedOut(String path) {
    if (!path.startsWith('/sos/')) return true;
    final own = _ref.read(ownSosProvider).valueOrNull;
    return own != null && path == Links.sos(own.id);
  }

  void _show(_Link link) {
    final router = _ref.read(routerProvider);
    final isOther = _enter(link.family);
    // The pages below still belong to the family one comes from.
    if (isOther) router.go(Links.home);
    if (Links.isTab(link.path) || link.path == Links.simple) {
      router.go(link.path);
    } else if (isOther || router.state.uri.path != link.path) {
      unawaited(router.push(link.path));
    }
  }

  /// Puts the family of a notification on the screen, and says whether it was another
  /// one. One the person is not in changes nothing.
  bool _enter(String? family) {
    if (family == null || family == _ref.read(activeFamilyProvider)) {
      return false;
    }
    final session = _ref.read(sessionProvider);
    final isIn =
        session is SignedIn &&
        (session.memberships ?? const []).any((m) => m.familyId == family);
    if (isIn) _ref.read(activeFamilyProvider.notifier).choose(family);
    return isIn;
  }
}

typedef _Link = ({String path, String? family});

final linkOpenerProvider = Provider<LinkOpener>(LinkOpener.new);
