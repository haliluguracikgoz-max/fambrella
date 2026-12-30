import 'dart:async';

import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/modules/emergency.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Help on a page without tabs, where other pages have nothing. It leads to the large
/// button; where that does nothing any more it calls the emergency number.
class SosRing extends ConsumerWidget {
  const SosRing({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final l10n = context.l10n;
    final style = context.type.label.tinted(c.sosText);
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    final callsOnly = !ref.watch(canCallForHelpProvider);
    void press() => callsOnly
        ? unawaited(ref.read(fbAlertProvider).dialEmergency())
        : context.go(Links.emergency);
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 6),
      child: Semantics(
        button: true,
        label: callsOnly ? '${l10n.sosCall}, $number' : l10n.coreSosSpoken,
        excludeSemantics: true,
        onTap: press,
        child: FbTap(
          onTap: press,
          shape: CircleBorder(side: BorderSide(color: c.sos, width: 1.5)),
          color: c.ground,
          child: SizedBox.square(
            dimension: FbSize.touch,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (callsOnly)
                  Icon(FbIconsFill.phone, size: 18, color: c.sosText),
                Text(
                  callsOnly ? context.format.isolate(number) : l10n.coreSos,
                  textScaler: TextScaler.noScaling,
                  style: callsOnly
                      ? style.copyWith(fontSize: 13, height: 14 / 13)
                      : style,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
