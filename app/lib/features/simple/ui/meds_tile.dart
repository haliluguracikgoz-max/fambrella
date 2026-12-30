import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "İlaçlarım", with the time of the dose that waits, or of the next one today.
class MedsTile extends StatelessWidget {
  const MedsTile(this.meds, {super.key});

  final PersonMeds meds;

  /// Nobody needs a button that leads to an empty page.
  static bool isFor(PersonMeds meds) =>
      meds.meds.isNotEmpty || meds.waiting.isNotEmpty;

  /// Something waits for an answer, and the tile is lit.
  static bool isLit(PersonMeds meds) => meds.waiting.isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final waiting = meds.due ?? meds.missed;
    final next = meds.next;
    final time =
        waiting?.onTheirClock ??
        (next?.day == meds.today ? next?.onTheirClock : null);
    return BigTile(
      icon: FbIcons.pill,
      label: context.l10n.simpleMeds,
      trail: time == null
          ? null
          : Semantics(
              label: MedsWords.of(context).mine(meds),
              excludeSemantics: true,
              child: BigNews(context.format.clock(time), isLit: isLit(meds)),
            ),
      onTap: () => unawaited(context.push(SimpleLinks.meds)),
    );
  }
}
