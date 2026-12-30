import 'dart:async';

import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

typedef CardChange = HealthCard Function(HealthCard card);

/// The sheet behind one line of the card. It closes when the server has the change;
/// without internet it says so and keeps what was chosen.
class CardSheet extends ConsumerStatefulWidget {
  const CardSheet({
    required this.memberId,
    required this.title,
    required this.save,
    required this.children,
    this.message,
    this.remove,
    super.key,
  });

  final String memberId;
  final String title;
  final String? message;
  final List<Widget> children;

  /// What "Kaydet" changes, on the newest card there is. Null as long as there is
  /// nothing to save.
  final CardChange? save;

  /// Clears the line. Null when it is empty already.
  final CardChange? remove;

  @override
  ConsumerState<CardSheet> createState() => _CardSheetState();
}

class _CardSheetState extends ConsumerState<CardSheet> {
  bool _isBusy = false;
  ApiError? _error;

  Future<void> _send(CardChange change) async {
    setState(() {
      _isBusy = true;
      _error = null;
    });
    try {
      await changeHealthCard(ref, widget.memberId, change);
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _error = error;
      });
    }
  }

  VoidCallback? _doing(CardChange? change) =>
      change == null || _isBusy ? null : () => unawaited(_send(change));

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: widget.title,
      message: widget.message,
      actions: [
        if (_error case final error?)
          Semantics(
            liveRegion: true,
            child: Text(
              error.text(l10n),
              style: context.type.caption.tinted(context.colors.sosText),
            ),
          ),
        FbButton(l10n.coreSave, busy: _isBusy, onPressed: _doing(widget.save)),
        if (widget.remove != null)
          FbButton.quiet(
            l10n.healthRemove,
            expand: true,
            onPressed: _doing(widget.remove),
          ),
      ],
      children: widget.children,
    );
  }
}
