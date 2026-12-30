import 'package:fambrella/features/sos/data/how_far.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Somebody the emergency of this phone is for, and how far it has got with them.
@immutable
class Helper {
  const Helper({
    required this.id,
    required this.name,
    required this.colorIndex,
    required this.state,
    this.photoUrl,
    this.phone,
    this.sms,
    this.presence,
    this.howFar,
    this.setOff,
    this.isFamily = true,
  });

  final String id;
  final String name;
  final int colorIndex;
  final String? photoUrl;
  final String? phone;
  final FbPersonState state;

  /// The text message to this person, when this phone writes to them.
  final SosSmsState? sms;

  /// Why their phone does not ring, as far as the family knows. Null while nobody has
  /// tried.
  final PresenceState? presence;
  final HowFar? howFar;

  /// How long ago they said that they are coming.
  final Duration? setOff;

  /// Not somebody from outside, who only gets a text message.
  final bool isFamily;

  bool get knows => const {
    FbPersonState.reached,
    FbPersonState.seen,
    FbPersonState.coming,
  }.contains(state);

  bool get hasText => sms == SosSmsState.sent || sms == SosSmsState.delivered;

  /// What happened to this person, as a sentence of its own.
  String words(FbFormat format) {
    final l10n = format.l10n;
    if (state == FbPersonState.coming) {
      if (_onTheWay(format) case final way?) return format.sentence(way);
    }
    return knows ? state.words(l10n)! : format.sentence(trouble(format));
  }

  /// "4 dakika uzakta, 12 dk önce yola çıktı". It may have waited for the internet, so
  /// it is only new when it really was said just now.
  String? _onTheWay(FbFormat format) {
    final setOff = this.setOff;
    final parts = [
      ?howFar?.away(format),
      if (setOff != null && setOff >= const Duration(minutes: 2))
        format.l10n.sosSetOff(when: format.ago(format.now.subtract(setOff))),
    ];
    return parts.isEmpty ? null : parts.join(format.comma);
  }

  /// Why they do not know yet and what is done about it, as inside a sentence:
  /// "telefon kapalı, SMS gönderildi".
  String trouble(FbFormat format) {
    final l10n = format.l10n;
    final parts = [
      ?switch (presence) {
        PresenceState.off => l10n.sosPhoneOff,
        PresenceState.unreachable => l10n.sosPhoneUnreachable,
        null => null,
        _ => l10n.sosNotReached,
      },
      ?switch (sms) {
        SosSmsState.sending => l10n.sosTextGoing,
        SosSmsState.sent => l10n.sosTextSent,
        SosSmsState.delivered => l10n.sosTextArrived,
        SosSmsState.failed => l10n.sosTextFailed,
        SosSmsState.waiting || SosSmsState.none || null => null,
      },
    ];
    return parts.isEmpty ? l10n.sosNotYet : parts.join(format.comma);
  }
}

/// What the page of the own SOS says: always the best news there is, and never anything
/// that is only hoped for. It lives from the phone itself, the family adds the faces.
@immutable
class OwnNews {
  const OwnNews._({
    required this.helpers,
    required this.passed,
    required this.isSent,
    required this.isOffline,
    required this.isFound,
  });

  /// [passed] is the time since the call for help. Without a [family] the names come
  /// from the phone, which keeps them for the text messages. [setOff]: how long after it
  /// somebody said that they are coming.
  factory OwnNews.of(
    SosProgress progress, {
    required DateTime now,
    required Duration passed,
    FamilyState? family,
    Locations locations = const Locations(),
    Map<String, Duration> setOff = const {},
    bool isOffline = false,
  }) {
    final texts = {for (final sms in progress.sms) ?sms.memberId: sms};
    final unreached = {for (final one in progress.unreached) one.memberId: one};
    final here = locations[family?.myId ?? '']?.at;

    FbPersonState stateOf(String id) {
      if (progress.coming.contains(id)) return FbPersonState.coming;
      if (progress.seen.contains(id)) return FbPersonState.seen;
      if (progress.reached.contains(id)) return FbPersonState.reached;
      if (_hasText(texts[id])) return FbPersonState.textMessage;
      return unreached.containsKey(id)
          ? FbPersonState.notReached
          : FbPersonState.waiting;
    }

    Helper helper(String id, int index, {Member? member, String? name}) =>
        Helper(
          id: id,
          name: member?.name ?? name ?? '',
          colorIndex: member?.colorIndex ?? index,
          photoUrl: member?.photoUrl,
          phone: texts[id]?.phone ?? unreached[id]?.phone ?? member?.phone,
          state: stateOf(id),
          sms: texts[id]?.state,
          presence: unreached.containsKey(id)
              ? member?.presence?.state ?? PresenceState.ok
              : null,
          howFar: progress.coming.contains(id)
              ? HowFar.of(locations[id]?.point, here, now: now)
              : null,
          setOff: switch (setOff[id]) {
            final after? => passed - after,
            null => null,
          },
        );

    final others = family?.others ?? const <Member>[];
    // Those in another family, or everybody while this phone does not know its own: the
    // names come with the emergency.
    final names = {
      for (final sms in texts.values) sms.memberId!: sms.name,
      for (final one in progress.unreached) one.memberId: one.name,
    }..removeWhere((id, _) => others.any((member) => member.id == id));

    return OwnNews._(
      helpers: [
        for (final (i, member) in others.indexed)
          helper(member.id, i, member: member),
        for (final (i, MapEntry(:key, :value)) in names.entries.indexed)
          helper(key, others.length + i, name: value),
        for (final (i, sms) in progress.sms.indexed)
          if (sms.memberId == null)
            Helper(
              id: sms.phone,
              name: sms.name,
              colorIndex: others.length + names.length + i,
              phone: sms.phone,
              state: _hasText(sms)
                  ? FbPersonState.textMessage
                  : FbPersonState.waiting,
              sms: sms.state,
              isFamily: false,
            ),
      ],
      passed: passed,
      isSent: progress.stage != SosStage.sending,
      isOffline: isOffline,
      isFound: here != null,
    );
  }

  static bool _hasText(SosSms? sms) =>
      sms?.state == SosSmsState.sent || sms?.state == SosSmsState.delivered;

  /// The family first, then people from outside.
  final List<Helper> helpers;
  final Duration passed;

  /// The server has it, or a text message went out.
  final bool isSent;
  final bool isOffline;

  /// The family sees a position of this phone.
  final bool isFound;

  /// Those who stand above the disc.
  List<Helper> get family => [...helpers.where((one) => one.isFamily)];

  /// As long as one waits for a phone to ring without doubting it.
  static const _patience = Duration(seconds: 20);

  /// Without text messages only the server is left, and it had its time.
  static const _patienceAlone = Duration(seconds: 8);

  List<Helper> _all(FbPersonState state) => [
    ...helpers.where((one) => one.state == state),
  ];

  bool get _somebodyKnows => helpers.any((one) => one.knows);

  /// The first phone that rings, as long as it is the only one: one is not the family.
  Helper? get _onlyOneRinging {
    final knowing = helpers.where((one) => one.knows);
    return knowing.length == 1 &&
            knowing.single.state == FbPersonState.reached &&
            family.length > 1
        ? knowing.single
        : null;
  }

  bool get _isTexting => helpers.any((one) => one.sms == SosSmsState.sending);
  bool get _hasTexted => helpers.any((one) => one.hasText);

  /// A text message will still go out when the time has come.
  bool get _willText => helpers.any((one) => one.sms == SosSmsState.waiting);

  /// Nobody knows of it, and it would be wrong to go on waiting. Then the page says so
  /// and offers what is left: the emergency number, and calling everybody by hand.
  bool get isAlone =>
      !_somebodyKnows &&
      !_isTexting &&
      !_hasTexted &&
      passed >= (_willText || isSent ? _patience : _patienceAlone);

  String title(FbFormat format) {
    final l10n = format.l10n;
    final coming = _all(FbPersonState.coming);
    if (coming.length == 1) {
      return l10n.sosOneComing(name: format.isolate(coming.single.name));
    }
    if (coming.length > 1) return l10n.sosManyComing(n: coming.length);
    final seen = _all(FbPersonState.seen);
    if (seen.length == 1) {
      return l10n.sosOneSaw(name: format.isolate(seen.single.name));
    }
    if (seen.length > 1) return l10n.sosManySaw(n: seen.length);
    if (_onlyOneRinging case final one?) {
      return l10n.sosOneRings(name: format.isolate(one.name));
    }
    if (_somebodyKnows) return l10n.sosReachedFamily;
    if (_isTexting) return l10n.sosTexting;
    if (_hasTexted) return l10n.sosTexted;
    if (isAlone) return l10n.sosNobodyReached;
    return isSent ? l10n.sosTelling : l10n.sosSending;
  }

  String line(FbFormat format) {
    final l10n = format.l10n;
    final coming = _all(FbPersonState.coming);
    if (coming.length == 1) {
      if (coming.single._onTheWay(format) case final way?) {
        return format.sentence(way);
      }
    }
    if (HowFar.nearest(coming.map((one) => one.howFar)) case final nearest?) {
      return l10n.sosNearest(away: nearest.away(format));
    }
    final seen = _all(FbPersonState.seen);
    if (coming.isNotEmpty || seen.isNotEmpty) {
      return isFound
          ? l10n.sosSeeYou(n: coming.isEmpty ? seen.length : coming.length)
          : l10n.sosWaitForAnswer;
    }
    if (_onlyOneRinging != null) return l10n.sosWaitForAnswer;
    if (_somebodyKnows) return l10n.sosPhonesRing;
    if (_isTexting || _hasTexted) {
      return isOffline ? l10n.sosNoInternet : l10n.sosAlsoInternet;
    }
    return isAlone ? l10n.sosUseRedButton : l10n.sosNobodyYet;
  }

  /// One sentence for what the faces do not make obvious.
  String? note(FbFormat format) {
    final l10n = format.l10n;
    if (!_somebodyKnows) {
      final gone = helpers.where((one) => one.hasText).length;
      if (gone == 0) return null;
      final left = helpers
          .where((one) => one.sms != null && one.sms != SosSmsState.none)
          .where((one) => !one.hasText)
          .length;
      return left == 0
          ? l10n.sosTextsGone(n: gone)
          : l10n.sosTextsGoneAndLeft(n: gone, left: left);
    }
    final missing = [
      ...helpers.where(
        (one) =>
            !one.knows &&
            (one.state != FbPersonState.waiting ||
                one.sms == SosSmsState.sending ||
                one.sms == SosSmsState.failed),
      ),
    ];
    if (missing.isEmpty) return null;
    // One person, or the same for everybody: with names.
    final troubles = {for (final one in missing) one.trouble(format)};
    if (troubles.length == 1) {
      return l10n.sosAboutSomebody(
        name: format.names([
          for (final one in missing) format.isolate(one.name),
        ]),
        what: troubles.single,
      );
    }
    final without = missing.where((one) => !one.hasText).length;
    return without == 0
        ? l10n.sosAboutSomebody(
            name: format.names([
              for (final one in missing) format.isolate(one.name),
            ]),
            what: l10n.sosTextSent,
          )
        : l10n.sosStillMissing(n: without);
  }
}
