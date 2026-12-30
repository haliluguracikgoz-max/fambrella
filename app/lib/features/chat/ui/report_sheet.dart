import 'dart:async';

import 'package:fambrella/features/chat/data/report.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Tells us about a message, a person or their photo. Nobody in the family learns of
/// it, and nothing in the app shows afterwards that there was a report.
///
/// For a person, [hasPhoto] lets the one who reports say which of the two it is about.
Future<void> showReportSheet(
  BuildContext context, {
  required ReportKind kind,
  required String targetId,
  bool hasPhoto = false,
}) async {
  final isSent = await showFbSheet<bool>(
    context,
    builder: (_) =>
        _ReportSheet(kind: kind, targetId: targetId, hasPhoto: hasPhoto),
  );
  if ((isSent ?? false) && context.mounted) {
    showFbToast(context, context.l10n.chatReportThanks);
  }
}

class _ReportSheet extends ConsumerStatefulWidget {
  const _ReportSheet({
    required this.kind,
    required this.targetId,
    required this.hasPhoto,
  });

  final ReportKind kind;
  final String targetId;
  final bool hasPhoto;

  @override
  ConsumerState<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends ConsumerState<_ReportSheet> {
  late var _report = Report(kind: widget.kind, targetId: widget.targetId);
  final _note = TextEditingController();
  ReportReason? _reason;

  /// Somebody is in danger. First comes help, then the report.
  bool _isUrgent = false;
  bool _isBusy = false;
  ApiError? _problem;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _choose(ReportReason reason) => setState(() {
    _reason = reason;
    _problem = null;
    _isUrgent = reason == ReportReason.danger;
  });

  Future<void> _send() async {
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await sendReport(ref, _report, reason: _reason!, note: _note.text);
      if (mounted) Navigator.of(context).pop(true);
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _isBusy = false;
          _problem = e;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_isUrgent,
    onPopInvokedWithResult: (didPop, _) {
      if (didPop) return;
      setState(() {
        _isUrgent = false;
        _reason = null;
      });
    },
    child: AnimatedSize(
      duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
      curve: FbMotion.ease,
      alignment: Alignment.bottomCenter,
      child: _isUrgent ? _help(context) : _question(context),
    ),
  );

  Widget _question(BuildContext context) {
    final l10n = context.l10n;
    final isOther = _reason == ReportReason.other;
    return FbSheet(
      title: switch (_report.kind) {
        ReportKind.message => l10n.chatReportMessage,
        ReportKind.photo => l10n.chatReportPhoto,
        ReportKind.member => l10n.chatReportPerson,
      },
      message: l10n.chatReportPromise,
      actions: [
        ?_problemLine(context),
        ValueListenableBuilder(
          valueListenable: _note,
          builder: (context, note, _) {
            final isReady =
                _reason != null && (!isOther || note.text.trim().isNotEmpty);
            return FbButton(
              l10n.chatReport,
              busy: _isBusy,
              onPressed: isReady ? _send : null,
            );
          },
        ),
      ],
      children: [
        if (widget.hasPhoto)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
            child: FbSegments(
              options: {
                ReportKind.member: l10n.chatReportAboutPerson,
                ReportKind.photo: l10n.chatReportAboutPhoto,
              },
              value: _report.kind,
              onChanged: (kind) => setState(
                () => _report = Report(kind: kind, targetId: widget.targetId),
              ),
            ),
          ),
        for (final reason in ReportReason.values)
          _ReasonRow(
            text: switch (reason) {
              ReportReason.harassment => l10n.chatReasonHarassment,
              ReportReason.sexual => l10n.chatReasonSexual,
              ReportReason.child => l10n.chatReasonChild,
              ReportReason.danger => l10n.chatReasonDanger,
              ReportReason.other => l10n.chatReasonOther,
            },
            isChosen: _reason == reason,
            onTap: _isBusy ? null : () => _choose(reason),
          ),
        if (isOther)
          Padding(
            padding: const EdgeInsets.fromLTRB(60, 4, 20, 0),
            child: FbTextField(
              controller: _note,
              hint: l10n.chatReportNote,
              spokenLabel: l10n.chatReportNote,
              autofocus: true,
              minLines: 1,
              maxLines: 4,
              maxLength: 1000,
              textCapitalization: TextCapitalization.sentences,
            ),
          ),
      ],
    );
  }

  Widget _help(BuildContext context) {
    final l10n = context.l10n;
    final number = context.format.isolate(
      ref.watch(emergencyNumberProvider).valueOrNull ?? '112',
    );
    return FbSheet(
      title: l10n.chatDangerTitle,
      message: l10n.chatDangerBody,
      actions: [
        ?_problemLine(context),
        FbButton.emergency(
          l10n.chatDangerCall(number: number),
          icon: FbIcons.phone,
          onPressed: () => ref.read(fbAlertProvider).dialEmergency(),
        ),
        FbButton.outline(
          l10n.chatDangerGoOn,
          expand: true,
          busy: _isBusy,
          onPressed: _send,
        ),
      ],
      children: const [],
    );
  }

  Widget? _problemLine(BuildContext context) => switch (_problem) {
    null => null,
    final problem => Semantics(
      liveRegion: true,
      child: Text(
        problem.text(context.l10n),
        style: context.type.caption.tinted(context.colors.warn),
      ),
    ),
  };
}

class _ReasonRow extends StatelessWidget {
  const _ReasonRow({
    required this.text,
    required this.isChosen,
    required this.onTap,
  });

  final String text;
  final bool isChosen;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return MergeSemantics(
      child: Semantics(
        inMutuallyExclusiveGroup: true,
        checked: isChosen,
        child: FbTap(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                children: [
                  AnimatedContainer(
                    duration: FbMotion.fast,
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        width: isChosen ? 7 : 1.5,
                        color: isChosen
                            ? c.rain
                            : c.inkSoft.withValues(alpha: 0.6),
                      ),
                    ),
                  ),
                  const SizedBox(width: FbSpace.x4),
                  Expanded(child: Text(text, style: context.type.body)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
