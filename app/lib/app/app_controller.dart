import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:fambrella/app/link_opener.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/modules/modules.dart';

/// Links to our website that Android hands to the app. The first one may have opened it.
final websiteLinksProvider = Provider<Stream<Uri>>(
  (ref) => AppLinks().uriLinkStream,
);

/// What happens besides the screens: connecting while the app is visible, following
/// sign-in and sign-out, passing on links and the language.
class AppController {
  AppController(this._ref) {
    _ref
      ..listen(sessionProvider, _onSession)
      ..listen(languageProvider, (_, language) {
        unawaited(_tellServer({'lang': language.code}));
      });
    final events = _core.events.listen(_onNative);
    final links = _ref
        .read(websiteLinksProvider)
        .listen((uri) => _links.open('$uri'));
    final pages = _router.routerDelegate..addListener(_tellPage);
    _ref
      ..onDispose(events.cancel)
      ..onDispose(links.cancel)
      ..onDispose(() => pages.removeListener(_tellPage));
  }

  final Ref _ref;
  bool _isVisible = true;
  String? _toldPage;

  GoRouter get _router => _ref.read(routerProvider);
  FbCore get _core => _ref.read(fbCoreProvider);
  LinkOpener get _links => _ref.read(linkOpenerProvider);
  SessionController get _session => _ref.read(sessionProvider.notifier);
  bool get _signedIn => _ref.read(sessionProvider) is SignedIn;

  /// After the first frame.
  Future<void> begin() async {
    await quietly(() async {
      final link = await _core.takeLaunchLink();
      if (link != null) _links.open(link);
    });
    await quietly(_session.forgetIfEndedElsewhere);
    if (_signedIn) await _enter(isNew: false);
  }

  /// The app is on screen again.
  void shown() {
    _isVisible = true;
    _tellPage();
    _ref.read(dayProvider.notifier).check();
    _ref.read(lastTouchProvider).now();
    if (!_hasPerson(_ref.read(sessionProvider))) return;
    unawaited(quietly(_core.reportActivity));
    if (!_signedIn) return;
    _ref.read(liveProvider).start();
    _ref.read(outboxProvider).kick();
  }

  /// Another app is in front: the native side goes on alone.
  void hidden() {
    _isVisible = false;
    _tellPage();
    _ref.read(liveProvider).stop();
  }

  /// No notification appears for the page somebody is looking at right now.
  void _tellPage() {
    final path = _router.routerDelegate.currentConfiguration.isEmpty
        ? ''
        : Links.standsFor(_router.state.uri.path);
    final page = _isVisible && Links.isKnown(path) ? path : null;
    if (page == _toldPage) return;
    _toldPage = page;
    unawaited(quietly(() => _core.setOpenLink(page)));
  }

  Future<void> _enter({required bool isNew}) async {
    _ref.read(liveProvider).start();
    unawaited(_ref.read(outboxProvider).load());
    if (!isNew) {
      unawaited(quietly(_session.configureNative));
      unawaited(quietly(_session.reload));
    }
    unawaited(quietly(_core.reportActivity));
    unawaited(quietly(_followTimezone));
    for (final module in _ref.read(featureModulesProvider)) {
      if (isNew) await quietly(() async => module.onSignedIn?.call(_ref));
      await quietly(() async => module.onStart?.call(_ref));
    }
  }

  void _onSession(Session? before, Session now) {
    if (now is SignedIn) {
      if (before is! SignedIn) unawaited(_enter(isNew: true));
      return;
    }
    if (before is SignedIn) _ref.read(liveProvider).stop();
    if (!_hasPerson(before) || _hasPerson(now)) return;
    for (final module in _ref.read(featureModulesProvider)) {
      unawaited(quietly(() async => module.onSignedOut?.call(_ref)));
    }
  }

  /// Also while the server wants a new code: the phone is still theirs.
  static bool _hasPerson(Session? session) =>
      session is SignedIn || session is SignedOut && session.before != null;

  void _onNative(FbEvent event) {
    switch (event) {
      case LinkOpened(:final link):
        _links.open(link);
      case SessionRevoked():
        unawaited(quietly(_session.forgetIfEndedElsewhere));
      case EnvelopeReceived() || ProtectionChanged():
        break;
    }
  }

  /// Reminders are planned in the time zone of the person.
  Future<void> _followTimezone() async {
    final device = await _ref.read(deviceInfoProvider.future);
    final timezone = device['timezone'];
    final known = _ref.read(userProvider)?.timezone;
    if (known != null && timezone is String && timezone != known) {
      await _tellServer({'timezone': timezone});
    }
  }

  Future<void> _tellServer(Json changes) async {
    if (_signedIn) await quietly(() => _session.updateMe(changes));
  }
}

final appControllerProvider = Provider<AppController>(AppController.new);
