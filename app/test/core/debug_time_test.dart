import 'dart:async';

import 'package:fambrella/core/debug_time.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('the log says when the page has news of the own SOS', (
    tester,
  ) async {
    final said = <String>[];
    final before = debugPrint;
    debugPrint = (text, {wrapWidth}) => said.add(text!);

    final phone = StreamController<SosProgress?>();
    addTearDown(phone.close);
    SosProgress sos(SosStage stage, {int reached = 0, bool isSilent = false}) =>
        SosProgress(
          id: 'sos-1',
          kind: isSilent ? SosKind.silent : SosKind.sos,
          stage: stage,
          reached: [for (var i = 0; i < reached; i++) 'member-$i'],
        );
    await tester.pumpWidget(
      ProviderScope(
        observers: [SosTimes()],
        overrides: [ownSosProvider.overrideWith((_) => phone.stream)],
        child: Consumer(
          builder: (_, ref, _) {
            ref.watch(ownSosProvider);
            return const SizedBox();
          },
        ),
      ),
    );
    Future<void> hear(SosProgress? progress) async {
      phone.add(progress);
      await tester.pump();
      await tester.pump();
    }

    await hear(sos(SosStage.sending));
    await hear(sos(SosStage.sent));
    await hear(sos(SosStage.sent));
    await hear(sos(SosStage.sent, reached: 5));
    await hear(null);
    await hear(sos(SosStage.sent, reached: 2, isSilent: true));

    debugPrint = before;
    expect(said, [
      'fb-time: page shows sending, reached 0, seen 0, coming 0',
      'fb-time: page shows sent, reached 0, seen 0, coming 0',
      'fb-time: page shows sent, reached 5, seen 0, coming 0',
    ]);
  });
}
