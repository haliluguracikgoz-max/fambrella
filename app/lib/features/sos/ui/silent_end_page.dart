import 'dart:async';

import 'package:fambrella/features/sos/data/left_out.dart';
import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/data/silent_choice.dart';
import 'package:fambrella/features/sos/ui/fleeting.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Ends a silent SOS. Whoever was left out would see this person again from now on, so
/// they stand here first, each with a switch. Then the phone asks for its lock.
///
/// It is still about a list, for whoever looks over a shoulder, and it closes without a
/// word.
class SilentEndPage extends ConsumerStatefulWidget {
  const SilentEndPage({required this.id, super.key});

  final String id;

  @override
  ConsumerState<SilentEndPage> createState() => _SilentEndPageState();
}

class _SilentEndPageState extends ConsumerState<SilentEndPage> {
  /// Member ids of those who shall not see this person again.
  final _off = <String>{};
  bool _isBusy = false;

  SosProgress? _running(AsyncValue<SosProgress?> own) => switch (own) {
    AsyncValue(valueOrNull: final sos?)
        when sos.id == widget.id && sos.stage != SosStage.ended =>
      sos,
    _ => null,
  };

  Future<void> _finish(List<LeftOut> leftOut) async {
    final l10n = context.l10n;
    final alert = ref.read(fbAlertProvider);
    final api = ref.read(apiProvider);
    setState(() => _isBusy = true);
    try {
      if (await alert.confirmOwner() == OwnerCheck.cancelled) return;
      // Before the end, so that nobody sees this person even for a moment.
      for (final one in leftOut) {
        if (!_off.contains(one.member.id)) continue;
        await api.put('/families/${one.familyId}/shares/${one.member.id}', {
          'mode': ShareMode.off.wire,
          'temp': null,
        });
      }
      await alert.endSos(widget.id, mistake: false);
    } on ApiError catch (error) {
      // It goes on: an end that shows this person after all would be worse.
      if (mounted) showFbToast(context, error.text(l10n));
    } on Exception {
      if (mounted) showFbToast(context, l10n.coreErrorTitle);
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  /// Everybody in the family on screen of whom the phone has not heard that they know.
  /// Rather one too many than one too few.
  List<LeftOut> _asFarAsKnown(SosProgress sos) {
    final family = ref.watch(familyNowProvider);
    final shares = ref.watch(sharesProvider).valueOrNull?.value;
    if (family == null || shares == null) return const [];
    final told = {
      ...sos.reached,
      for (final one in sos.unreached) one.memberId,
      for (final one in sos.sms) ?one.memberId,
    };
    return leftOutOf(family, shares.items, isTold: told.contains);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(ownSosProvider, (_, own) {
      if (!own.hasValue || _running(own) != null) return;
      whenInFront(context, () => context.go(Links.home));
    });
    final l10n = context.l10n;
    final sos = _running(ref.watch(ownSosProvider));
    final asked = ref.watch(leftOutProvider);
    final leftOut =
        asked.valueOrNull ??
        (asked.hasError && sos != null ? _asFarAsKnown(sos) : null);
    return Fleeting(
      isAsking: _isBusy,
      child: FbPage(
        title: l10n.sosListDone,
        subtitle: sos == null ? null : _whoKnows(context, sos),
        bottom: FbButton(
          l10n.sosFinish,
          busy: _isBusy,
          onPressed: leftOut == null ? null : () => unawaited(_finish(leftOut)),
        ),
        body: leftOut == null
            ? const FbSkeletonRows(count: 2)
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (leftOut.isNotEmpty) _fromNowOn(leftOut),
                  // Whoever takes the phone could read it there. This is the moment in which
                  // it can go.
                  if (sos != null && _hasTexted(sos))
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
                      child: Text(
                        l10n.sosTextStays,
                        style: context.type.caption.tinted(
                          context.colors.inkSoft,
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  /// Everybody who was left out, with a switch.
  Widget _fromNowOn(List<LeftOut> leftOut) => FbGroup.people(
    title: context.l10n.sosWhoFromNow,
    footer: leftOut.any((one) => one.tellsAdmins)
        ? context.l10n.sosWhoFromNowChild
        : null,
    children: [
      for (final one in leftOut)
        FbSwitchRow(
          leading: MemberAvatar(one.member, showState: false),
          title: context.format.isolate(one.member.name),
          value: !_off.contains(one.member.id),
          onChanged: _isBusy
              ? null
              : (isOn) => setState(
                  () => isOn
                      ? _off.remove(one.member.id)
                      : _off.add(one.member.id),
                ),
        ),
    ],
  );

  /// Whether a text message of it may lie in the messages of this phone.
  bool _hasTexted(SosProgress sos) => sos.sms.any(
    (one) => one.state != SosSmsState.none && one.state != SosSmsState.waiting,
  );

  /// "Nermin geliyor, Kemal ve Zeynep gördü", and below it who is close by, because no
  /// sound has told them. On a phone that does not show the choice yet only who comes: from
  /// all the others one could tell who was left out.
  String? _whoKnows(BuildContext context, SosProgress sos) {
    final format = context.format;
    final l10n = format.l10n;
    final news = ownNews(ref, sos, format.now);
    List<String> names(FbPersonState state) => [
      for (final one in news.helpers)
        if (one.state == state) format.isolate(one.name),
    ];
    final showsAll = ref.watch(silentChoiceOpensProvider) == null;
    final coming = names(FbPersonState.coming);
    final seen = showsAll ? names(FbPersonState.seen) : const <String>[];
    final near = [
      if (showsAll)
        for (final one in news.helpers)
          if (sos.near.contains(one.id) && !one.knows) format.isolate(one.name),
    ];
    final answered = [
      if (coming.isNotEmpty)
        l10n.sosNamesComing(n: coming.length, names: format.names(coming)),
      if (seen.isNotEmpty)
        l10n.sosNamesSaw(n: seen.length, names: format.names(seen)),
    ].join(format.comma);
    final lines = [
      if (answered.isNotEmpty) answered else if (showsAll) l10n.sosNobodySaw,
      if (near.isNotEmpty)
        l10n.sosNamesNear(n: near.length, names: format.names(near)),
    ];
    return lines.isEmpty ? null : lines.join('\n');
  }
}
