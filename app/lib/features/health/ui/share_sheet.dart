import 'dart:async';
import 'dart:ui' as ui;

import 'package:fambrella/core/media/file_sharing.dart';
import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/shared_card.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// Shows the card as the picture it becomes, and hands it to another app: a message, a
/// printer, the photos. Whoever sends it has seen everything that is on it.
class ShareSheet extends ConsumerStatefulWidget {
  const ShareSheet(this.person, this.card, {super.key});

  final Member person;
  final HealthCard card;

  @override
  ConsumerState<ShareSheet> createState() => _ShareSheetState();
}

class _ShareSheetState extends ConsumerState<ShareSheet> {
  final _picture = GlobalKey();
  bool _isBusy = false;
  bool _hasFailed = false;

  Future<void> _share() async {
    setState(() {
      _isBusy = true;
      _hasFailed = false;
    });
    final sharing = ref.read(fileSharingProvider);
    try {
      final picture =
          _picture.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await picture.toImage(pixelRatio: 3);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      await sharing.share(
        png!.buffer.asUint8List(),
        name: 'health-card.png',
        mimeType: 'image/png',
      );
      if (mounted) Navigator.of(context).pop();
    } on Object {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _hasFailed = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    return FbSheet(
      title: l10n.healthShare,
      message: l10n.healthShareWho,
      actions: [
        if (_hasFailed)
          Semantics(
            liveRegion: true,
            child: Text(
              l10n.healthShareFailed,
              style: context.type.caption.tinted(c.sosText),
            ),
          ),
        FbButton(
          l10n.coreShare,
          busy: _isBusy,
          onPressed: () => unawaited(_share()),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page.copyWith(top: 8),
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.sizeOf(context).height * 0.46,
              ),
              child: FittedBox(
                child: DecoratedBox(
                  position: DecorationPosition.foreground,
                  decoration: BoxDecoration(
                    borderRadius: FbRadius.buttonAll,
                    border: Border.all(color: c.line),
                  ),
                  child: ClipRRect(
                    borderRadius: FbRadius.buttonAll,
                    child: RepaintBoundary(
                      key: _picture,
                      child: SharedCard(widget.person, widget.card),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
