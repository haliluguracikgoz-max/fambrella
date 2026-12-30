import 'dart:async';

import 'package:fambrella/features/sos/data/own_news.dart';
import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The own SOS while it runs: does somebody know, and is somebody coming?
///
/// Everything on it comes from the phone, so it is there without internet, without the
/// family and right after a restart. It never says more than what is certain.
class RunningPage extends ConsumerWidget {
  const RunningPage(this.progress, {super.key});

  final SosProgress progress;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final number = ref.watch(emergencyNumberProvider).valueOrNull ?? '112';
    // From now on nobody has to practise.
    ref.watch(hasTriedSosProvider);
    return ScreenOn(
      child: FbLiveBuilder(
        every: const Duration(seconds: 1),
        builder: (context) {
          final format = context.format;
          final news = ownNews(ref, progress, format.now);
          return RoundStage(
            title: news.title(format),
            line: news.line(format),
            note: news.note(format),
            people: [for (final one in news.family) one.face(format)],
            onFace: (face) =>
                unawaited(_showHelpers(context, progress, id: face.id)),
            onMore: () => unawaited(_showHelpers(context, progress)),
            disc: RunningDisc(since: news.passed, label: l10n.sosRunning),
            foot: news.isAlone
                ? _ToCall([
                    for (final one in news.helpers)
                      if (one.phone != null) one,
                  ])
                : null,
            buttons: [
              FbButton.emergency(
                l10n.sosCallNumber(number: number),
                icon: FbIcons.phone,
                onPressed: () => callEmergency(ref),
              ),
              FbHoldBar(
                l10n.sosSafe,
                onHeld: () => unawaited(endOwnSos(context, ref, progress.id)),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// "Güvendeyim": asks for the phone's own lock, so that nobody else can end it, then
/// tells the family. The page leaves when the phone says that it is over.
Future<void> endOwnSos(BuildContext context, WidgetRef ref, String id) async {
  final l10n = context.l10n;
  final alert = ref.read(fbAlertProvider);
  final endedHere = ref.read(endedHereProvider.notifier);
  final isConnected = ref.read(linkStateProvider).valueOrNull?.connected;
  // This page is gone by the time there is something to say.
  final above = Navigator.of(context, rootNavigator: true).context;
  try {
    if (await alert.confirmOwner() == OwnerCheck.cancelled) return;
    endedHere.state = id;
    await alert.endSos(id, mistake: false);
  } on Exception {
    // It goes on, which is better than a family that wrongly believes in a good end.
    endedHere.state = null;
    if (above.mounted) {
      showFbToast(above, l10n.coreErrorTitle, isAboutHelp: true);
    }
    return;
  }
  if (!above.mounted) return;
  showFbToast(
    above,
    isConnected ?? false ? l10n.sosSafeKnown : l10n.sosSafeTelling,
    actionLabel: l10n.sosMistake,
    onAction: () => unawaited(_sayMistake(above, alert, id)),
    isAboutHelp: true,
  );
}

Future<void> _sayMistake(BuildContext context, FbAlert alert, String id) async {
  final l10n = context.l10n;
  var text = l10n.sosMistakeTelling;
  try {
    await alert.endSos(id, mistake: true);
  } on Exception {
    text = l10n.coreErrorTitle;
  }
  if (context.mounted) showFbToast(context, text, isAboutHelp: true);
}

extension on Helper {
  FbShelterPerson face(FbFormat format) => FbShelterPerson(
    id: id,
    name: name,
    colorIndex: colorIndex,
    photoUrl: photoUrl,
    state: state,
    spoken: '$name, ${words(format)}',
  );

  FbAvatar get avatar => FbAvatar(
    name: name,
    colorIndex: colorIndex,
    photoUrl: photoUrl,
    state: state,
  );
}

/// Everybody in words. A tap calls them.
class _ToCall extends StatelessWidget {
  const _ToCall(this.helpers);

  final List<Helper> helpers;

  @override
  Widget build(BuildContext context) => FbGroup.people(
    children: [
      for (final one in helpers)
        FbRow(
          leading: one.avatar,
          title: one.name,
          subtitle: one.words(context.format),
          onTap: switch (one.phone) {
            final phone? => () => callPhone(context, phone),
            null => null,
          },
          trailing: one.phone == null
              ? null
              : Icon(
                  FbIcons.phone,
                  color: context.colors.ink,
                  semanticLabel: context.l10n.sosCallPerson,
                ),
        ),
    ],
  );
}

/// One person, or everybody, in words. It follows the news while it is open.
Future<void> _showHelpers(
  BuildContext context,
  SosProgress progress, {
  String? id,
}) => showFbSheet<void>(
  context,
  builder: (context) => Consumer(
    builder: (context, ref, _) {
      final now = ref.watch(ownSosProvider).valueOrNull ?? progress;
      final news = ownNews(ref, now, context.format.now);
      return FbSheet(
        children: [
          _ToCall([
            for (final one in news.helpers)
              if (id == null || one.id == id) one,
          ]),
        ],
      );
    },
  ),
);
