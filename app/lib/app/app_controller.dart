import 'dart:async';

import 'package:fambrella/app/link_opener.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/domain/session/device_info.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/semantics.dart';

/// What happens besides the screens: connecting while the app is visible, following
/// sign-in and sign-out, passing on links and the language.
class AppController {
  AppController(this._ref) {
    _ref
      ..listen(sessionProvider, _onSession)
      ..listen(languageProvider, (_, language) {
        unawaited(_tellServer({'lang': language.code}));
      });
    // Nothing may be read while a provider is being renewed, so a moment later.
    _ref.listen(
      activeFamilyProvider,
      (before, now) => scheduleMicrotask(() {
        if (_isOver) return;
        if (before != null && now != null) _leaveBehind(before);
        _tellPage();
      }),
    );
    // Of a silent one nothing may show, so its page stays what it is without one.
    _ref.listen(
      ownSosProvider.select((own) => own.valueOrNull),
      (_, own) => scheduleMicrotask(() {
        _callsForHelp =
            own != null &&
            own.kind != SosKind.silent &&
            own.stage != SosStage.ended;
        if (!_isOver) _tellHelp();
      }),
      fireImmediately: true,
    );
    final events = _core.events.listen(_onNative);
    final pages = _router.routerDelegate..addListener(_tellPage);
    FbUndisturbed.changes.addListener(_tellHelp);
    final semantics = SemanticsBinding.instance
      ..addSemanticsActionListener(_onAssisted);
    _ref
      ..onDispose(() => _isOver = true)
      ..onDispose(events.cancel)
      ..onDispose(() => pages.removeListener(_tellPage))
      ..onDispose(() => FbUndisturbed.changes.removeListener(_tellHelp))
      ..onDispose(() => semantics.removeSemanticsActionListener(_onAssisted));
  }

  /// What a screen reader does only because somebody asked for it. It also reads out and
  /// scrolls by itself when a page appears, and that is nobody.
  static const _byPerson = {
    SemanticsAction.tap,
    SemanticsAction.longPress,
    SemanticsAction.dismiss,
    SemanticsAction.customAction,
    SemanticsAction.increase,
    SemanticsAction.decrease,
    SemanticsAction.expand,
    SemanticsAction.collapse,
    SemanticsAction.setText,
    SemanticsAction.copy,
    SemanticsAction.cut,
    SemanticsAction.paste,
  };

  final Ref _ref;
  bool _isVisible = true;
  bool _isOver = false;
  String? _toldPage;
  bool _callsForHelp = false;

  /// Null: nothing yet. The phone may still believe what an app said that is gone.
  bool? _toldHelp;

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

  /// The app is on screen again. That says nothing about a person: it may lie open below
  /// while an alarm lights up the phone of somebody who cannot move, and counting that as
  /// "used the phone" would end the alarm. The native side reports fingers and keys.
  void shown() {
    _isVisible = true;
    _tellPage();
    _ref.read(dayProvider.notifier).check();
    _ref.read(lastTouchProvider).now();
    if (!_signedIn) return;
    _ref.read(liveProvider).start();
    _ref.read(outboxProvider).kick();
  }

  /// A screen reader acts on the page itself, so no finger reaches the native side.
  void _onAssisted(SemanticsActionEvent event) {
    if (!_byPerson.contains(event.type)) return;
    _ref.read(lastTouchProvider).now();
    if (!_hasPerson(_ref.read(sessionProvider))) return;
    unawaited(quietly(_core.reportActivity));
  }

  /// Another app is in front: the native side goes on alone.
  void hidden() {
    _isVisible = false;
    _tellPage();
    _ref.read(liveProvider).stop();
  }

  /// Somebody is no longer in [family] and has another one. What lies open belongs to the
  /// old one, and what is written there would go to the new one. Only an SOS stays.
  void _leaveBehind(String family) {
    final session = _ref.read(sessionProvider);
    final isIn =
        session is SignedIn &&
        (session.memberships ?? const []).any((m) => m.familyId == family);
    if (isIn || isEmergencyPage(_router.state.uri.path)) return;
    _router.go(Links.home);
  }

  /// No notification appears for the page somebody is looking at right now. The same
  /// page of another family is another page.
  void _tellPage() {
    _tellHelp();
    final path = Links.standsFor(_path);
    final page = _isVisible && Links.isKnown(path)
        ? Links.of(path, family: _ref.read(activeFamilyProvider))
        : null;
    if (page == _toldPage) return;
    _toldPage = page;
    unawaited(quietly(() => _core.setOpenLink(page)));
  }

  /// No card of somebody else opens above the button for help, under a finger that holds
  /// one anywhere, and while somebody is asked whether they need help. Not so while
  /// practising: whoever only practises should see a real alarm at once. Of an SOS that
  /// runs the native side knows by itself.
  void _tellHelp() {
    final showsButton =
        !_callsForHelp &&
        const {Links.emergency, Links.silentSos}.contains(_path);
    final isOpen = _isVisible && (showsButton || !FbUndisturbed.isOver);
    if (isOpen == _toldHelp) return;
    _toldHelp = isOpen;
    unawaited(
      quietly(() => _ref.read(fbAlertProvider).sosPage(isOpen: isOpen)),
    );
  }

  String get _path => _router.routerDelegate.currentConfiguration.isEmpty
      ? ''
      : _router.state.uri.path;

  Future<void> _enter({required bool isNew}) async {
    _ref.read(liveProvider).start();
    unawaited(_ref.read(outboxProvider).load());
    if (!isNew) {
      unawaited(quietly(_session.configureNative));
      unawaited(quietly(_session.reload));
    }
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
