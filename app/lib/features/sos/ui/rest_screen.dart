import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The SOS tab while nothing is wrong: help is one press away.
class RestScreen extends ConsumerStatefulWidget {
  const RestScreen({super.key});

  @override
  ConsumerState<RestScreen> createState() => _RestScreenState();
}

class _RestScreenState extends ConsumerState<RestScreen> {
  /// Let go too early: the title says so for a moment.
  Timer? _tooShort;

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

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    final hasTabs = ref.watch(stageProvider) == AppStage.ready;

    return RoundStage(
      action: hasTabs
          ? null
          : FbIconButton(
              FbIcons.x,
              label: l10n.coreClose,
              // Leads to wherever this person has got to.
              onPressed: () => context.go(Links.home),
            ),
      // What to do stands above the button, where no hand covers it.
      title: _tooShort == null ? l10n.coreHoldHint(n: 2) : l10n.sosHoldLonger,
      line: l10n.sosHoldWho(number: number),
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
          FbRow(
            icon: FbIcons.speakerSlash,
            title: l10n.sosSilent,
            onTap: () => context.push(silentPath),
          ),
          const FbHairline(indent: 60),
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

/// The three letters on the large button.
class SosWord extends StatelessWidget {
  const SosWord({required this.color, super.key});

  final Color color;

  @override
  Widget build(BuildContext context) => Text(
    context.l10n.coreSos,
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
