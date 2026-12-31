import 'dart:async';

import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/licence/licence.dart';
import 'package:fambrella/domain/session/session.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// How far somebody has come. Decides which part of the app is open.
enum AppStage {
  signedOut,

  /// The server wants a new code from the person of this phone. Nothing is forgotten,
  /// and SOS works all the while.
  signInAgain,

  /// Signed in, but we do not know the families yet.
  opening,

  /// Neither the trial nor the subscription lasts any longer. Open are the page that
  /// sells, the way out with everything that belongs to it, and what helps in need.
  closed,
  noFamily,

  /// In a family, but name and permissions are not done on this phone.
  setup,

  /// The big-button interface.
  simple,
  ready;

  /// Not inside yet, and nothing of their own is on this phone so far.
  static const firstMinutes = {signedOut, noFamily, setup};
}

final stageProvider = Provider<AppStage>((ref) {
  final session = ref.watch(sessionProvider);
  if (session is SignedOut) {
    return session.before == null ? AppStage.signedOut : AppStage.signInAgain;
  }
  final memberships = (session as SignedIn).memberships;
  if (memberships == null) return AppStage.opening;
  if (ref.watch(isClosedProvider)) return AppStage.closed;
  if (memberships.isEmpty) return AppStage.noFamily;
  if (!ref.watch(setupDoneProvider)) return AppStage.setup;
  return ref.watch(simpleModeProvider) ? AppStage.simple : AppStage.ready;
});

/// Whether the person has been through name and permissions on this phone.
final setupDoneProvider = NotifierProvider<SetupDone, bool>(SetupDone.new);

class SetupDone extends Notifier<bool> {
  static const _key = 'user.setup';

  @override
  bool build() {
    ref.watch(accountKeyProvider);
    return ref.watch(settingsStoreProvider)[_key] == 'done';
  }

  /// Opens the app. Called at the end of the onboarding.
  void finish() {
    state = true;
    unawaited(ref.read(settingsStoreProvider).set(_key, 'done'));
  }
}

/// An SOS works as long as the native side knows this phone, also when the sign-in has
/// ended or the app has not finished opening.
bool isEmergencyPage(String path) =>
    path == Links.emergency ||
    path.startsWith('${Links.emergency}/') ||
    path.startsWith('/sos/');

/// Where somebody has to go instead of [path], or null when [path] is fine.
String? gate(AppStage stage, String path) {
  bool under(String root) => path == root || path.startsWith('$root/');
  if (isEmergencyPage(path)) return null;
  final isInvite = under('/i');
  final isForOneMoreFamily = const {
    Links.newFamily,
    Links.joinFamily,
    Links.startSharing,
  }.contains(path);
  final isEntry =
      under(Links.welcome) ||
      under(Links.signIn) ||
      under(Links.opening) ||
      under(Links.start) && !isForOneMoreFamily;
  switch (stage) {
    case AppStage.signedOut:
      final fits = under(Links.welcome) || under(Links.signIn);
      return fits ? null : Links.welcome;
    case AppStage.signInAgain:
      return under(Links.signIn) ? null : Links.signIn;
    case AppStage.opening:
      return path == Links.opening ? null : Links.opening;
    case AppStage.closed:
      final fits =
          under(Links.licence) ||
          under(Links.settings) ||
          under(Links.devices) ||
          path == Links.family ||
          under('/family/handover') ||
          // Whoever has said yes may take it back at any time.
          under(Links.healthConsent) ||
          // What was running when it ended runs to its end. Nothing new begins.
          path.startsWith('/checkins/') ||
          path.startsWith('/timers/') ||
          path.startsWith('/trips/');
      return fits ? null : Links.licence;
    case AppStage.noFamily:
      final fits =
          under(Links.start) ||
          under(Links.settings) ||
          under(Links.devices) ||
          under(Links.licence) ||
          isInvite ||
          // Of whoever was taken out of the family it goes on, and they can end it.
          path.startsWith('/timers/');
      return fits ? null : Links.start;
    case AppStage.setup:
      // Somebody else's emergency cannot wait for our permissions.
      final fits =
          under(Links.start) ||
          under(Links.settings) ||
          under(Links.devices) ||
          under(Links.licence) ||
          under(Links.locationDisclosure) ||
          under(Links.smsDisclosure) ||
          under(Links.inviteSomebody) ||
          isInvite ||
          under('/checkins') ||
          under('/timers');
      return fits ? null : Links.start;
    case AppStage.simple:
      return isForOneMoreFamily ? null : _bigPageFor(path);
    case AppStage.ready:
      return isEntry || under(Links.simple) ? Links.home : null;
  }
}

/// The page of the big-button interface that stands for [path], or null when [path] is
/// fine there. Everything without a big page of its own leads to the large tiles: nobody
/// lands outside by accident, not even through a notification.
String? _bigPageFor(String path) {
  bool under(String root) => path == root || path.startsWith('$root/');
  final isFine =
      under(Links.simple) ||
      // Somebody needs an answer, or the page asks before the phone does.
      under('/checkins') ||
      under('/timers') ||
      under(Links.healthConsent) ||
      under(Links.locationDisclosure) ||
      under(Links.smsDisclosure) ||
      // The message before the trial ends leads there.
      under(Links.licence) ||
      Links.inviteIn(path) != null;
  if (isFine) return null;
  if (under(Links.messages)) return '${Links.simple}$path';
  if (under('/member')) return '${Links.simple}/call';
  if (path == Links.health && FbBuild.health) return '${Links.simple}$path';
  final isMedicine = under(Links.today) || under('/meds');
  return isMedicine && FbBuild.health ? '${Links.simple}/meds' : Links.simple;
}
