import 'package:fambrella/features/sos/data/own_sos.dart';
import 'package:fambrella/features/sos/ui/received_page.dart';
import 'package:fambrella/features/sos/ui/running_page.dart';
import 'package:fambrella/features/sos/ui/silent_list_page.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// One emergency. The own one comes from the phone alone and needs neither the server nor
/// a family; everybody else's comes from the server.
class SosScreen extends ConsumerStatefulWidget {
  const SosScreen({required this.id, super.key});

  final String id;

  @override
  ConsumerState<SosScreen> createState() => _SosScreenState();
}

class _SosScreenState extends ConsumerState<SosScreen> {
  /// What the phone said last about this emergency, once it has said that it is its own.
  SosProgress? _own;
  bool _isLeaving = false;

  @override
  void didUpdateWidget(SosScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.id == widget.id) return;
    _own = null;
    _isLeaving = false;
  }

  @override
  Widget build(BuildContext context) {
    final own = ref.watch(ownSosProvider);
    final now = own.valueOrNull;
    final isRunning = now?.id == widget.id && now?.stage != SosStage.ended;
    if (isRunning) _own = now;

    if (_own case final mine?) {
      if (own.hasValue && !isRunning) _leave(mine);
      return mine.kind == SosKind.silent
          ? SilentListPage(id: mine.id)
          : RunningPage(mine);
    }
    // For a moment only the phone knows whether this is its own. A page about somebody
    // else must not flash up in front of a person in danger.
    return own.isLoading && !own.hasValue
        ? ColoredBox(color: context.colors.ground)
        : ReceivedPage(id: widget.id);
  }

  /// It is over. If something lies above this page, it leaves when its turn comes.
  void _leave(SosProgress mine) {
    if (_isLeaving || !(ModalRoute.isCurrentOf(context) ?? true)) return;
    _isLeaving = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final above = Navigator.of(context, rootNavigator: true).context;
      final text = context.l10n.sosOver;
      // Ended on the lock screen or by somebody in the family, so nobody has said it yet.
      // About a silent one nobody ever does.
      final isNews =
          mine.kind != SosKind.silent && ref.read(endedHereProvider) != mine.id;
      fbGoBack(context);
      if (isNews) showFbToast(above, text, isAboutHelp: true);
    });
  }
}
