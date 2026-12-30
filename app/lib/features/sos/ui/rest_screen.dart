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

    return AnnotatedRegion(
      value: fbSystemBars(context),
      child: ColoredBox(
        color: c.ground,
        child: SafeArea(
          child: CustomScrollView(
            slivers: [
              SliverFillRemaining(
                hasScrollBody: false,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (!hasTabs)
                      Align(
                        alignment: AlignmentDirectional.centerEnd,
                        child: FbIconButton(
                          FbIcons.x,
                          label: l10n.coreClose,
                          // Leads to wherever this person has got to.
                          onPressed: () => context.go(Links.home),
                        ),
                      ),
                    // What to do stands above the button, where no hand covers it.
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 28, 20, 24),
                      child: Column(
                        spacing: 4,
                        children: [
                          Semantics(
                            header: true,
                            liveRegion: true,
                            child: Text(
                              _tooShort == null
                                  ? l10n.coreHoldHint(n: 2)
                                  : l10n.sosHoldLonger,
                              textAlign: TextAlign.center,
                              style: t.title,
                            ),
                          ),
                          Text(
                            l10n.sosHoldBody,
                            textAlign: TextAlign.center,
                            style: t.body.tinted(c.inkSoft),
                          ),
                        ],
                      ),
                    ),
                    const Spacer(flex: 3),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      child: Center(
                        child: FbShelter(
                          people: [
                            for (final member
                                in family?.others ?? const <Member>[])
                              FbShelterPerson(
                                id: member.id,
                                name: member.name,
                                colorIndex: member.colorIndex,
                                photoUrl: member.photoUrl,
                              ),
                          ],
                          child: FbHoldButton(
                            label: l10n.coreSosSpoken,
                            size: FbShelter.size,
                            onHeld: () => unawaited(startSos(context, ref)),
                            onReleasedEarly: _explain,
                            child: Text(
                              l10n.coreSos,
                              textScaler: TextScaler.noScaling,
                              style: t.display
                                  .copyWith(fontSize: 60, height: 1)
                                  .tinted(c.onSos),
                            ),
                          ),
                        ),
                      ),
                    ),
                    const Spacer(flex: 2),
                    FbRow(
                      icon: FbIcons.speakerSlash,
                      title: l10n.sosSilent,
                      onTap: () => context.push(silentPath),
                    ),
                    const FbHairline(indent: 60),
                    FbRow(
                      icon: FbIcons.phone,
                      title: l10n.sosCall,
                      value: number,
                      chevron: false,
                      onTap: () => ref.read(fbAlertProvider).dialEmergency(),
                    ),
                    const SizedBox(height: FbSpace.x2),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The page that starts a silent SOS.
const silentPath = '/emergency/silent';
