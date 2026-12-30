import 'dart:async';

import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/modules/modules.dart';

/// What the first minutes ask, each on a page of its own and in this order. Whoever
/// closes the app in between goes on where they were.
enum StartStep {
  /// How the family calls me.
  name('/start/name'),

  /// Start a family or join one.
  family('/start/family'),

  /// Who sees me there, for whoever has joined.
  sharing(Links.startSharing),

  /// Our own words about the position, then the questions of Android.
  location('/start/location'),
  notifications('/start/notifications'),
  battery('/start/battery'),

  /// Who may sound a siren here, and that it rings on a silent phone.
  sound('/start/sound'),
  protected('/start/protected');

  const StartStep(this.path);

  final String path;

  /// After the position these are counted, "1 / 3".
  static const counted = [notifications, battery, sound];
}

/// The steps somebody has answered on this phone: true is a yes, false is "Şimdi değil".
/// Nobody is asked twice.
final answeredProvider = NotifierProvider<AnsweredSteps, Map<StartStep, bool>>(
  AnsweredSteps.new,
);

class AnsweredSteps extends Notifier<Map<StartStep, bool>> {
  /// `name,location:no`: a no is written behind the step.
  static const _key = 'user.answered';
  static const _no = ':no';

  @override
  Map<StartStep, bool> build() {
    ref.watch(accountKeyProvider);
    final said = (ref.read(settingsStoreProvider)[_key] ?? '').split(',');
    return {
      for (final step in StartStep.values)
        if (said.contains(step.name))
          step: true
        else if (said.contains('${step.name}$_no'))
          step: false,
    };
  }

  /// Whoever goes back may answer differently, and the last answer counts.
  void add(StartStep step, {bool isYes = true}) {
    if (state[step] == isYes) return;
    state = {...state, step: isYes};
    final said = [
      for (final MapEntry(key: step, value: isYes) in state.entries)
        isYes ? step.name : '${step.name}$_no',
    ].join(',');
    unawaited(ref.read(settingsStoreProvider).set(_key, said));
  }
}

/// Whether somebody has joined the family on screen without having said who sees them
/// there. Joining comes first and shares with nobody, so the question comes back until it
/// is answered, on another phone too.
///
/// Whoever was here before is not asked when somebody new comes: they show as much as they
/// show the others, and nothing to somebody who is paid to care.
final openSharingProvider = FutureProvider.autoDispose<bool>((ref) async {
  if (ref.watch(activeFamilyProvider) == null) return false;
  final (family, shares) = await (
    ref.watch(familyProvider.future),
    ref.watch(sharesProvider.future),
  ).wait;
  bool isPaid(String id) => family.value.member(id)?.role == Role.caregiver;
  final mine = [
    for (final share in shares.value.items)
      if (!isPaid(share.memberId)) share.mine,
  ];
  final open = [
    for (final share in mine)
      if (!share.isChosen) share,
  ];
  bool isOff(Share share) => share.mode == ShareMode.off;
  return open.isNotEmpty &&
      open.every(isOff) &&
      !mine.any((share) => share.isChosen && isOff(share));
});

/// Where the first minutes go on. `/start` always leads there.
String nextStep(
  T Function<T>(ProviderListenable<T>) read,
  Map<Guard, GuardState> guards,
) {
  final answered = read(answeredProvider);
  final name = read(userProvider)?.displayName ?? '';
  if (name.isEmpty) return StartStep.name.path;
  if (_hasJoined(read) && !answered.containsKey(StartStep.sharing)) {
    return StartStep.sharing.path;
  }
  if (read(keptInviteProvider) case final code?) return Links.invite(code);
  if (read(stageProvider) == AppStage.noFamily) return StartStep.family.path;
  for (final step in const [StartStep.location, ...StartStep.counted]) {
    if (!answered.containsKey(step) && _isOpen(step, guards)) return step.path;
  }
  return StartStep.protected.path;
}

/// Came into the family on screen by an invitation. Whether they have answered on another
/// phone is for the page of that question to find out, `/start` does not wait for it.
bool _hasJoined(T Function<T>(ProviderListenable<T>) read) {
  final session = read(sessionProvider);
  final id = read(activeFamilyProvider);
  return session is SignedIn &&
      (session.memberships ?? const <Membership>[]).any(
        (family) => family.familyId == id && family.role != Role.owner,
      );
}

/// Whether there is anything left to ask. What the phone does not tell counts as open.
bool _isOpen(StartStep step, Map<Guard, GuardState> guards) {
  bool lacks(Guard guard) =>
      (guards[guard] ?? GuardState.missing) == GuardState.missing;
  return switch (step) {
    StartStep.location =>
      lacks(Guard.location) || lacks(Guard.backgroundLocation),
    StartStep.notifications => lacks(Guard.notifications),
    StartStep.battery => lacks(Guard.battery),
    // Who may sound a siren is a question for everybody.
    _ => true,
  };
}

/// The counted steps on this phone: what is allowed already is left out, unless it was
/// allowed on the way through here.
List<StartStep> countedSteps(
  Map<StartStep, bool> answered,
  Map<Guard, GuardState> guards,
) => [
  for (final step in StartStep.counted)
    if (answered.containsKey(step) || _isOpen(step, guards)) step,
];
