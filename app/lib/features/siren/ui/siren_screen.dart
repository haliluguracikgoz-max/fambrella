import 'dart:async';

import 'package:fambrella/features/siren/data/siren.dart';
import 'package:fambrella/features/siren/data/siren_news.dart';
import 'package:fambrella/features/siren/data/sirens.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// Rings the phones of some of the family until they answer, also silent ones: who is to
/// hear it and why, and then what comes of it.
class SirenScreen extends ConsumerStatefulWidget {
  const SirenScreen({this.to, super.key});

  /// Chosen from the start.
  final String? to;

  @override
  ConsumerState<SirenScreen> createState() => _SirenScreenState();
}

class _SirenScreenState extends ConsumerState<SirenScreen> {
  /// The page keeps its picture in one place, whatever stands below it.
  static const _room = (4, 5);

  late Set<String> _chosen = {?widget.to};

  /// One of the ready reasons. Otherwise [_own] counts.
  String? _reason;
  final _own = TextEditingController();

  /// The siren this page is about: the one that rings, or the last one.
  String? _id;

  /// Why it did not get through.
  ApiError? _problem;

  /// From here on the page follows this person and no older siren.
  bool _isTouched = false;

  @override
  void dispose() {
    _own.dispose();
    super.dispose();
  }

  String? get _message {
    final own = _own.text.trim();
    return _reason ?? (own.isEmpty ? null : own);
  }

  /// Another choice is another siren.
  void _change(VoidCallback change) => setState(() {
    change();
    _id = null;
    _problem = null;
    _isTouched = true;
  });

  Future<void> _ring(Set<String> to, String? message) async {
    final me = ref.read(familyNowProvider)?.myId;
    if (me == null) return;
    // The same one again when nobody knows whether it got through.
    final id = _problem == null ? const Uuid().v4() : _id!;
    FocusScope.of(context).unfocus();
    setState(() {
      _id = id;
      _problem = null;
      _isTouched = true;
    });
    try {
      await ref
          .read(sirenPressProvider.notifier)
          .ring(id, fromId: me, to: to, message: message);
    } on ApiError catch (e) {
      if (mounted && _id == id) setState(() => _problem = e);
    }
  }

  /// Back to the choice, with the same people and the same words.
  Future<void> _stop(Siren siren) async {
    final l10n = context.l10n;
    final message = siren.message;
    _change(() {
      _chosen = {for (final target in siren.targets) target.memberId};
      _reason = _reasons(l10n).contains(message) ? message : null;
      _own.text = _reason == null ? message ?? '' : '';
    });
    try {
      await ref.read(sirenPressProvider.notifier).stop(siren.id);
    } on ApiError {
      if (mounted) showFbToast(context, l10n.sirenStopsItself);
    }
  }

  /// Says first what will happen, because it is loud.
  Future<void> _tryHere() async {
    final l10n = context.l10n;
    final yes = await confirmFb(
      context,
      title: l10n.sirenTryTitle,
      message: l10n.sirenTryBody,
      action: l10n.sirenTryNow,
    );
    if (yes) await quietly(ref.read(fbAlertProvider).testSiren);
  }

  static List<String> _reasons(L10n l10n) => [
    l10n.sirenCallMe,
    l10n.sirenComeHome,
    l10n.sirenWhereAreYou,
    l10n.sirenComeDown,
  ];

  @override
  Widget build(BuildContext context) {
    final family = ref.watch(familyNowProvider);
    final sirens = ref.watch(ownSirensProvider);
    final id = _id;
    final siren = id != null
        ? sirens.byId(id)
        : _isTouched
        ? null
        : sirens.running(context.format.now, memberId: widget.to);
    if (family == null || siren == null || siren.stoppedAt != null) {
      return _choice(context, family);
    }
    // Stays here when it is over, to say how it ended.
    _id = siren.id;
    return FbLiveBuilder(
      every: const Duration(seconds: 1),
      builder: (context) => _news(
        context,
        SirenNews.of(siren, family: family, now: context.format.now),
      ),
    );
  }

  Widget _choice(BuildContext context, FamilyState? family) {
    final l10n = context.l10n;
    final format = context.format;
    final refusedBy =
        ref.watch(sirensProvider).valueOrNull?.value.refusedBy ?? const {};
    final people = [...?family?.others.where(family.canRingSiren)];
    final chosen = [
      for (final member in people)
        if (_chosen.contains(member.id) && !refusedBy.contains(member.id))
          member,
    ];
    final asked = widget.to;
    final refused = refusedBy.contains(asked) ? family?.member(asked!) : null;
    final problem = _problem;

    void choose(String id) => _change(() {
      _chosen = _chosen.contains(id)
          ? _chosen.difference({id})
          : {..._chosen, id};
    });

    void tap(Member member) {
      if (!refusedBy.contains(member.id)) return choose(member.id);
      final phone = member.phone;
      showFbToast(
        context,
        l10n.sirenRefusedBy(name: format.isolate(member.name)),
        actionLabel: phone == null ? null : l10n.sirenCall,
        onAction: phone == null ? null : () => callPhone(context, phone),
      );
    }

    return RoundStage(
      hasBar: true,
      onBack: () => fbGoBack(context),
      action: FbIconButton(
        FbIcons.speakerHigh,
        label: l10n.sirenTryTitle,
        onPressed: () => unawaited(_tryHere()),
      ),
      title: problem != null
          ? l10n.sirenDidNotRing
          : chosen.isEmpty
          ? l10n.sirenWho
          : chosen.length == people.length && people.length > 1
          ? l10n.sirenEverybody
          : l10n.sirenFor(
              names: format.names([for (final member in chosen) member.name]),
            ),
      line: switch (problem) {
        ApiError(isOffline: true) => l10n.sirenOffline,
        final problem? => problem.text(l10n),
        null when refused != null => l10n.sirenRefusedBy(
          name: format.isolate(refused.name),
        ),
        null when family != null && people.isEmpty => l10n.sirenNobodyThere,
        null => l10n.sirenEvenSilent,
      },
      room: _room,
      people: [
        for (final member in people)
          FbShelterPerson(
            id: member.id,
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
            state: chosen.contains(member)
                ? FbPersonState.seen
                : FbPersonState.waiting,
            spoken: chosen.contains(member)
                ? l10n.sirenChosen(name: member.name)
                : member.name,
          ),
      ],
      onFace: (face) => tap(family!.member(face.id)!),
      onMore: () => unawaited(
        showFbSheet<void>(
          context,
          builder: (_) => StatefulBuilder(
            builder: (context, setState) => FbSheet(
              title: l10n.sirenWho,
              children: [
                for (final member in people)
                  FbSwitchRow(
                    leading: _faceOf(member),
                    title: member.name,
                    subtitle: refusedBy.contains(member.id)
                        ? l10n.sirenDoesNotAllow
                        : null,
                    value:
                        _chosen.contains(member.id) &&
                        !refusedBy.contains(member.id),
                    onChanged: refusedBy.contains(member.id)
                        ? null
                        : (_) => setState(() => choose(member.id)),
                  ),
              ],
            ),
          ),
        ),
      ),
      disc: chosen.isEmpty
          ? _PaleDisc(onTap: () => showFbToast(context, l10n.sirenChooseFirst))
          : _hold({for (final member in chosen) member.id}, _message),
      foot: _Foot(
        child: problem == null
            ? _why(l10n)
            : _People([
                for (final member in chosen) _Person(member, message: _message),
              ]),
      ),
    );
  }

  /// Ready reasons, or own words.
  Widget _why(L10n l10n) {
    final reasons = _reasons(l10n);
    final chosen = _reason == null ? -1 : reasons.indexOf(_reason!);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        FbChipRow(
          chosen: chosen < 0 ? null : chosen,
          children: [
            for (final (i, reason) in reasons.indexed)
              FbChip(
                label: reason,
                selected: i == chosen,
                onTap: () => _change(() {
                  _reason = i == chosen ? null : reason;
                  _own.clear();
                }),
              ),
          ],
        ),
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _own,
            hint: l10n.sirenOwnWords,
            spokenLabel: l10n.sirenOwnWords,
            maxLength: 80,
            textInputAction: TextInputAction.done,
            onChanged: (_) => _change(() => _reason = null),
          ),
        ),
      ],
    );
  }

  Widget _news(BuildContext context, SirenNews news) {
    final format = context.format;
    final l10n = context.l10n;
    final siren = news.siren;
    final again = news.again;
    final note = news.note(format);
    return RoundStage(
      hasBar: true,
      onBack: news.isRunning ? null : () => fbGoBack(context),
      title: news.title(format),
      line: news.line(format),
      room: _room,
      people: [
        for (final (:member, :target) in news.people)
          FbShelterPerson(
            id: member.id,
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
            state: news.face(target),
          ),
      ],
      disc: news.isRunning
          ? _StopDisc(onTap: () => unawaited(_stop(siren)))
          : again.isEmpty
          ? const _PaleDisc()
          : _hold(again, siren.message),
      foot: _Foot(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _People([
              for (final (:member, :target) in news.people)
                if (news.words(target, l10n) case final words?)
                  _Person(
                    member,
                    words: words,
                    message: siren.message,
                    hasAnswered: target.state == SirenState.answered,
                  ),
            ]),
            if (note != null)
              Padding(
                padding: FbSpace.page.copyWith(top: 8, bottom: 8),
                child: Text(
                  note,
                  textAlign: TextAlign.center,
                  style: context.type.caption.tinted(context.colors.inkSoft),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _hold(Set<String> to, String? message) {
    final l10n = context.l10n;
    return FbHoldButton(
      label: l10n.sirenTitle,
      size: FbShelter.size,
      color: context.colors.action,
      onHeld: () => unawaited(_ring(to, message)),
      onReleasedEarly: () => showFbToast(context, l10n.coreHoldMore),
      child: DiscWords(FbIconsFill.siren, l10n.coreHold),
    );
  }
}

FbAvatar _faceOf(Member member) => FbAvatar(
  name: member.name,
  colorIndex: member.colorIndex,
  photoUrl: member.photoUrl,
);

class _StopDisc extends StatelessWidget {
  const _StopDisc({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: FbTap(
      onTap: onTap,
      shape: const CircleBorder(),
      color: context.colors.action,
      child: SizedBox.square(
        dimension: FbShelter.size,
        child: DiscWords(FbIconsFill.stop, context.l10n.sirenStop, size: 48),
      ),
    ),
  );
}

/// There is nobody it could ring for.
class _PaleDisc extends StatelessWidget {
  const _PaleDisc({this.onTap});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    enabled: false,
    child: FbTap(
      onTap: onTap,
      shape: const CircleBorder(),
      color: context.colors.line,
      child: SizedBox.square(
        dimension: FbShelter.size,
        child: DiscWords(
          FbIconsFill.siren,
          context.l10n.coreHold,
          color: context.colors.inkSoft,
        ),
      ),
    ),
  );
}

/// Always at least as tall as the reasons, so that the button does not move when it has
/// been pressed.
class _Foot extends StatelessWidget {
  const _Foot({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 112),
      child: Align(alignment: Alignment.bottomCenter, child: child),
    ),
  );
}

class _People extends StatelessWidget {
  const _People(this.people);

  final List<_Person> people;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final (i, person) in people.indexed) ...[
        if (i > 0) const FbHairline(indent: 76),
        person,
      ],
    ],
  );
}

/// What became of it for one person, and the other two ways to reach them.
class _Person extends StatelessWidget {
  const _Person(
    this.member, {
    required this.message,
    this.words,
    this.hasAnswered = false,
  });

  final Member member;

  /// Goes into the text message.
  final String? message;
  final String? words;
  final bool hasAnswered;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final phone = hasAnswered ? null : member.phone;
    return FbRow(
      leading: _faceOf(member),
      title: member.name,
      subtitle: words,
      padding: EdgeInsetsDirectional.only(
        start: FbSpace.margin,
        end: phone == null ? FbSpace.margin : 8,
      ),
      onTap: () => unawaited(context.push(Links.member(member.id))),
      trailing: phone == null
          ? null
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                FbIconButton(
                  FbIcons.chatText,
                  label: l10n.sirenText,
                  onPressed: () => writeText(context, phone, message),
                ),
                FbIconButton(
                  FbIcons.phone,
                  label: l10n.sirenCall,
                  onPressed: () => callPhone(context, phone),
                ),
              ],
            ),
    );
  }
}
