import 'dart:async';

import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The SOS tab while nothing is wrong: help is one press away, also for somebody who
/// opens it for the very first time.
class RestScreen extends ConsumerStatefulWidget {
  const RestScreen({super.key});

  @override
  ConsumerState<RestScreen> createState() => _RestScreenState();
}

class _RestScreenState extends ConsumerState<RestScreen> {
  /// Let go too early: the title says so for a moment.
  Timer? _tooShort;

  /// Whether the row for practising is there. Looked up only when the page comes to the
  /// front: it never goes, and nothing moves, while a finger may be on the button.
  bool _offersPractice = false;
  bool _isInFront = false;
  bool _isBackFromPractice = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final wasInFront = _isInFront;
    _isInFront = TickerMode.valuesOf(context).enabled;
    if (wasInFront || !_isInFront) return;
    if (!_isBackFromPractice) _offersPractice = !ref.read(hasTriedSosProvider);
    _isBackFromPractice = false;
  }

  @override
  void dispose() {
    _tooShort?.cancel();
    super.dispose();
  }

  void _explain() {
    _tooShort?.cancel();
    setState(() {
      _tooShort = Timer(const Duration(seconds: 3), () {
        if (mounted) setState(() => _tooShort = null);
      });
    });
  }

  void _practise() {
    _isBackFromPractice = true;
    unawaited(context.push(Links.sosPractice));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    // Practice is for whoever has time for it, never for somebody who is not inside yet
    // or has been signed out.
    final hasTabs = ref.watch(stageProvider) == AppStage.ready;
    const line = FbHairline(indent: 60);

    return RoundStage(
      action: hasTabs ? null : const RestClose(),
      // What to do stands above the button, where no hand covers it.
      title: _tooShort == null ? l10n.coreHoldHint(n: 2) : l10n.sosHoldLonger,
      line: switch (ref.watch(listenersProvider)) {
        FamilyListens() => l10n.sosHoldWho(number: number),
        OnlyTexts(count: 0) => l10n.sosHoldNobody(number: number),
        OnlyTexts(:final count) => l10n.sosHoldTexts(n: count, number: number),
      },
      people: [
        for (final member in family?.others ?? const <Member>[])
          FbShelterPerson(
            id: member.id,
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
          ),
      ],
      disc: FbHoldButton(
        label: l10n.coreSosSpoken,
        size: FbShelter.size,
        onHeld: () => unawaited(startSos(context, ref)),
        onReleasedEarly: _explain,
        child: SosWord(color: c.onSos),
      ),
      foot: Column(
        children: [
          if (hasTabs && _offersPractice) ...[
            FbRow(
              icon: FbIcons.handTap,
              title: l10n.sosTryDo,
              value: l10n.sosTryQuiet,
              onTap: _practise,
            ),
            line,
          ],
          FbRow(
            icon: FbIcons.speakerSlash,
            title: l10n.sosSilent,
            onTap: () => context.push(silentPath),
          ),
          line,
          FbRow(
            icon: FbIcons.phone,
            title: l10n.sosCall,
            trailing: Text(number, style: t.label.tabular),
            onTap: () => ref.read(fbAlertProvider).dialEmergency(),
          ),
          const SizedBox(height: FbSpace.x2),
        ],
      ),
    );
  }
}

/// Closes the tab where there are no others to go to.
class RestClose extends StatelessWidget {
  const RestClose({super.key});

  @override
  Widget build(BuildContext context) => FbIconButton(
    FbIcons.x,
    label: context.l10n.coreClose,
    // Leads to wherever this person has got to.
    onPressed: () => context.go(Links.home),
  );
}

/// The three letters on the large button, or [text] in their place.
class SosWord extends StatelessWidget {
  const SosWord({required this.color, this.text, super.key});

  final Color color;
  final String? text;

  @override
  Widget build(BuildContext context) => Text(
    text ?? context.l10n.coreSos,
    textScaler: TextScaler.noScaling,
    style: context.type.display.copyWith(
      fontSize: 64,
      height: 1,
      fontWeight: FontWeight.w700,
      letterSpacing: -0.5,
      color: color,
    ),
  );
}

/// The page that starts a silent SOS.
const silentPath = '/emergency/silent';
