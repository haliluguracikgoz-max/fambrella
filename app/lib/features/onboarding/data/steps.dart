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

/// The steps somebody has answered on this phone, with a yes or with a no. Nobody is
/// asked twice.
final answeredProvider = NotifierProvider<AnsweredSteps, Set<StartStep>>(
  AnsweredSteps.new,
);

class AnsweredSteps extends Notifier<Set<StartStep>> {
  static const _key = 'user.answered';

  @override
  Set<StartStep> build() {
    ref.watch(accountKeyProvider);
    final names = (ref.read(settingsStoreProvider)[_key] ?? '').split(',');
    return {
      for (final step in StartStep.values)
        if (names.contains(step.name)) step,
    };
  }

  void add(StartStep step) {
    if (state.contains(step)) return;
    state = {...state, step};
    final names = [for (final step in state) step.name].join(',');
    unawaited(ref.read(settingsStoreProvider).set(_key, names));
  }
}

/// The family somebody has joined without having said yet who may see them there. Joining
/// comes first and shares with nobody, so the question comes back until it is answered.
final openSharingProvider = NotifierProvider<OpenSharing, OpenQuestion?>(
  OpenSharing.new,
);

/// [code] is the invitation they came with.
typedef OpenQuestion = ({String code, String familyId});

class OpenSharing extends Notifier<OpenQuestion?> {
  static const _key = 'user.openSharing';

  static String pathOf(String code) => '${Links.invite(code)}/sharing';

  @override
  OpenQuestion? build() {
    ref.watch(accountKeyProvider);
    return switch (ref.read(settingsStoreProvider)[_key]?.split(' ')) {
      [final code, final familyId] => (code: code, familyId: familyId),
      _ => null,
    };
  }

  void ask({required String code, required String familyId}) {
    state = (code: code, familyId: familyId);
    _keep('$code $familyId');
  }

  void answered() {
    state = null;
    _keep(null);
  }

  void _keep(String? text) =>
      unawaited(ref.read(settingsStoreProvider).set(_key, text));
}

/// Where the first minutes go on. `/start` always leads there.
String nextStep(
  T Function<T>(ProviderListenable<T>) read,
  Map<Guard, GuardState> guards,
) {
  final answered = read(answeredProvider);
  final name = read(userProvider)?.displayName ?? '';
  if (name.isEmpty) return StartStep.name.path;
  if (read(openSharingProvider) case (:final code, familyId: _)?) {
    return OpenSharing.pathOf(code);
  }
  if (read(keptInviteProvider) case final code?) return Links.invite(code);
  if (read(stageProvider) == AppStage.noFamily) return StartStep.family.path;
  for (final step in const [StartStep.location, ...StartStep.counted]) {
    if (!answered.contains(step) && _isOpen(step, guards)) return step.path;
  }
  return StartStep.protected.path;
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
  Set<StartStep> answered,
  Map<Guard, GuardState> guards,
) => [
  for (final step in StartStep.counted)
    if (answered.contains(step) || _isOpen(step, guards)) step,
];
