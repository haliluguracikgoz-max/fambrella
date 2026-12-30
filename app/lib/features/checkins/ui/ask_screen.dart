import 'dart:async';

import 'package:fambrella/features/checkins/ui/checkin_screen.dart';
import 'package:fambrella/features/checkins/ui/checkins_screen.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// One tap asks: "Nasılsın?" goes out the moment this opens, and then this is the page of
/// that question. It never pretends: what did not go out is said at once, with calling as
/// the other way.
class AskScreen extends ConsumerStatefulWidget {
  const AskScreen({this.memberId, super.key});

  /// Null asks everybody.
  final String? memberId;

  @override
  ConsumerState<AskScreen> createState() => _AskScreenState();
}

class _AskScreenState extends ConsumerState<AskScreen> {
  /// Trying again never asks twice.
  final _requestId = const Uuid().v4();

  List<Checkin>? _asked;
  ApiError? _problem;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_ask()));
  }

  Future<void> _ask() async {
    if (!mounted) return;
    setState(() => _problem = null);
    try {
      final family = (await ref.read(familyProvider.future)).value;
      final one = widget.memberId;
      if (one != null) {
        // Whoever asks again wants to see what has become of the first time.
        final open = ref.read(openQuestionProvider(one));
        if (open != null && open.fromIds.contains(family.myId)) {
          if (mounted) setState(() => _asked = [open]);
          return;
        }
      }
      final asked = await ref.read(checkinActionsProvider).ask([
        for (final member in family.active)
          if (one == null ? !family.isMe(member) : member.id == one) member.id,
      ], requestId: _requestId);
      if (mounted) setState(() => _asked = asked);
    } on ApiError catch (error) {
      if (!mounted) return;
      // Not when something has opened above this page meanwhile, for example the own SOS.
      final isInFront = ModalRoute.of(context)?.isCurrent ?? true;
      if (error.details['sosId'] case final String sosId when isInFront) {
        context.pushReplacement(Links.sos(sosId));
        return;
      }
      setState(() => _problem = error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final asked = _asked;
    if (asked != null) {
      return widget.memberId == null
          ? CheckinsScreen(known: asked)
          : CheckinScreen(id: asked.first.id, known: asked.first);
    }
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final person = family?.member(widget.memberId ?? '');
    final problem = _problem;
    if (problem == null) {
      return FbPage(
        title: person == null
            ? l10n.checkinsAskingAll
            : l10n.checkinsAskingOne(name: context.format.isolate(person.name)),
        body: const FbSkeletonRows(count: 3, avatar: false),
      );
    }
    // No answer came back: it may have gone out all the same.
    final isUnsure = problem.code == ApiErrorCode.timeout;
    // Any other refusal would be the same a second time.
    final canTry = problem.isOffline || problem.code == ApiErrorCode.internal;
    return FbPage(
      bottom: LowerButtons(
        children: [
          if (person != null && canCall(person))
            FbButton(
              l10n.checkinsCall,
              icon: FbIcons.phone,
              onPressed: () => callPhone(context, person.phone!),
            ),
          if (canTry)
            FbButton.outline(
              l10n.coreRetry,
              onPressed: () => unawaited(_ask()),
            ),
        ],
      ),
      body: FbMessage(
        icon: problem.isOffline ? FbIcons.wifiSlash : FbIcons.warningCircle,
        title: isUnsure ? l10n.checkinsUnsure : l10n.checkinsNotSent,
        body: isUnsure ? l10n.checkinsNeverTwice : problem.text(l10n),
      ),
    );
  }
}
