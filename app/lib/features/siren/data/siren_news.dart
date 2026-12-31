import 'package:fambrella/features/siren/data/siren.dart';
import 'package:fambrella/modules/modules.dart';

/// A siren in words: what goes on at this moment, or how it ended.
class SirenNews {
  SirenNews.of(this.siren, {required FamilyState family, required this.now})
    : isRunning = siren.isRunning(now),
      people = [
        for (final member in family.others)
          for (final target in siren.targets)
            if (target.memberId == member.id) (member: member, target: target),
      ];

  final Siren siren;
  final DateTime now;
  final bool isRunning;

  /// In the order of the family.
  final List<({Member member, SirenTarget target})> people;

  bool _any(SirenState state) => people.any((one) => one.target.state == state);

  String title(FbFormat format) {
    final l10n = format.l10n;
    if (isRunning) {
      final ringing = people
          .where((one) => siren.isRinging(one.target, now))
          .length;
      if (ringing > 0) return l10n.sirenRinging(n: ringing);
      return _any(SirenState.ringing)
          ? l10n.sirenNoAnswerYet
          : l10n.sirenReaching;
    }
    final here = [
      for (final (:member, :target) in people)
        if (target.state == SirenState.answered) member.name,
    ];
    if (here.isNotEmpty) {
      return here.length > 1 && here.length == people.length
          ? l10n.sirenAllAnswered
          : l10n.sirenAnswered(n: here.length, names: format.names(here));
    }
    return _any(SirenState.ringing) ? l10n.sirenNoAnswer : l10n.sirenDidNotRing;
  }

  /// "0:24 · “Beni ara”", afterwards when it was.
  String line(FbFormat format) {
    final passed = Duration(seconds: now.difference(siren.at).inSeconds);
    final time = isRunning
        ? format.countdown(passed)
        : format.sentence(format.moment(siren.at));
    final message = siren.message;
    return message == null
        ? time
        : format.l10n.sirenLine(time: time, message: format.isolate(message));
  }

  /// What still can happen. Null when nothing will.
  String? note(FbFormat format) {
    if (isRunning) {
      final isBetweenRounds =
          _any(SirenState.ringing) &&
          !people.any((one) => siren.isRinging(one.target, now));
      return isBetweenRounds ? format.l10n.sirenAgain : null;
    }
    final passed = now.difference(siren.at);
    return _any(SirenState.unreachable) && passed < const Duration(minutes: 10)
        ? format.l10n.sirenLater
        : null;
  }

  /// What became of it for one person. Null while there is hope: then the face says
  /// enough.
  String? words(SirenTarget target, L10n l10n) => switch (target.state) {
    SirenState.answered => l10n.sirenSaidHere,
    SirenState.unreachable => l10n.coreAnswerNotReached,
    SirenState.failed => l10n.sirenIsSilent,
    SirenState.notAllowed => l10n.sirenDoesNotAllow,
    SirenState.limited => l10n.sirenTooOften,
    SirenState.sent || SirenState.delivered || SirenState.ringing =>
      siren.isOpen(target, now) ? null : l10n.sirenGaveNoAnswer,
  };

  FbPersonState face(SirenTarget target) => switch (target.state) {
    SirenState.answered => FbPersonState.seen,
    SirenState.ringing when siren.isOpen(target, now) => FbPersonState.ringing,
    SirenState.sent ||
    SirenState.delivered ||
    SirenState.ringing => FbPersonState.waiting,
    _ => FbPersonState.notReached,
  };

  /// For whom it can be sounded once more: whoever has not answered, otherwise the same
  /// people again.
  Set<String> get again {
    Set<String> those(bool Function(SirenState) test) => {
      for (final (:member, :target) in people)
        if (test(target.state)) member.id,
    };
    final silent = those(
      (state) => switch (state) {
        SirenState.answered ||
        SirenState.notAllowed ||
        SirenState.limited => false,
        _ => true,
      },
    );
    return silent.isNotEmpty
        ? silent
        : those((state) => state == SirenState.answered);
  }
}
